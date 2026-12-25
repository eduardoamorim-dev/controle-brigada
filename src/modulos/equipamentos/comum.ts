import type { Acao } from "@/modulos/auditoria/catalogo";
import "server-only";
import { eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { resumoDe } from "@/modulos/comum/resumo";
import { local } from "@/modulos/estrutura/schema";
import {
  AcessoNegado,
  type AlcanceDaEdificacao,
  type Ator,
  concessoesPara,
  exigir,
  pode,
} from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { envioDeEquipamentos, equipamento, equipamentoEvento } from "./schema";

export const VER = "equipamentos.ver" as const;
export const EDITAR = "equipamentos.editar" as const;
export const RETIRAR = "equipamentos.excluir" as const;
export const ETIQUETAS = "equipamentos.etiquetas" as const;
type Permissao = typeof VER | typeof EDITAR | typeof RETIRAR | typeof ETIQUETAS;

export const SEM_ESTE =
  "Este equipamento não está mais disponível. Recarregue a página.";
export const MUDOU =
  "Isto mudou enquanto você editava. Recarregue a página para ver como ficou.";
export const SEM_ESTE_LOCAL =
  "Este local não está mais disponível. Recarregue a página.";
export const LOCAL_ARQUIVADO = "Este local foi arquivado. Escolha outro.";

/**
 * A pessoa vê o item, mas não pode mexer nele: a frase é a de sempre, e a tela
 * sabe que precisa reler.
 */
export class SemPermissaoNoItem extends AcessoNegado {}

export function lerId(valor: unknown, mensagem: string, campo?: string) {
  const lido = z.guid().safeParse(valor);
  if (!lido.success) throw new RegraDeNegocio(mensagem, campo);
  return lido.data;
}

/** Recusa de saída quem não pode em lugar nenhum, antes de qualquer trabalho. */
export function exigirEmAlgumLugar(ator: Ator, permissao: Permissao) {
  if (!ator.concessoes.some((c) => c.permissao === permissao)) {
    throw new AcessoNegado(permissao);
  }
}

/**
 * A condição de banco para "o que esta pessoa alcança". Pede a junção com
 * `edificacao`. Undefined: tudo. Falso: nada.
 */
export function noAlcance(ator: Ator, permissao: Permissao) {
  const concessoes = concessoesPara(ator, permissao);
  if (concessoes.some((c) => !c.unidadeId)) return undefined;
  if (concessoes.length === 0) return sql`false`;
  return or(
    ...concessoes.map((c) =>
      c.edificacaoId
        ? eq(equipamento.edificacaoId, c.edificacaoId)
        : eq(edificacao.unidadeId, c.unidadeId as string),
    ),
  );
}

/**
 * Uma fora do alcance recusa tudo. Quem nem vê o lugar ouve que não existe;
 * quem vê mas não pode mexer ouve que não pode.
 */
export async function exigirNasEdificacoes(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  edificacaoIds: string[],
  naoHa = SEM_ESTE,
  /** O campo do formulário que escolheu o lugar, se houver. */
  campo?: string,
) {
  // Duas voltas: primeiro se vê TODOS, depois se pode em todos. Numa só, um
  // item visto sem permissão responderia antes de um oculto, e a diferença
  // contaria que o oculto existe.
  const vistos: AlcanceDaEdificacao[] = [];
  for (const id of new Set(edificacaoIds)) {
    const alcance = await alcanceDaEdificacao(ator, id, tx);
    if (
      !alcance ||
      !(pode(ator, VER, alcance) || pode(ator, permissao, alcance))
    ) {
      throw new RegraDeNegocio(naoHa, campo);
    }
    vistos.push(alcance);
  }
  for (const alcance of vistos) exigir(ator, permissao, alcance);
}

/** O local, os de cima, a edificação e a unidade: nenhum arquivado. */
export async function localAberto(tx: Transacao, localId: string) {
  const { rows } = await tx.execute(sql`
    with recursive acima as (
      select id, pai_id, arquivado_em from ${local} where id = ${localId}
      union all
      select p.id, p.pai_id, p.arquivado_em from ${local} p
        join acima a on p.id = a.pai_id
    )
    select exists (select 1 from acima where arquivado_em is not null)
        or e.arquivado_em is not null
        or u.arquivado_em is not null as fechado
      from ${local} l
      join ${edificacao} e on e.id = l.edificacao_id
      join ${unidade} u on u.id = e.unidade_id
     where l.id = ${localId}`);
  return (rows[0] as { fechado: boolean } | undefined)?.fechado === false;
}

/** Onde se quer pôr um equipamento: existe, está aberto e a pessoa pode ali. */
export async function destino(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  localId: string,
) {
  const [achado] = await tx.select().from(local).where(eq(local.id, localId));
  if (!achado) throw new RegraDeNegocio(SEM_ESTE_LOCAL, "localId");
  await exigirNasEdificacoes(
    tx,
    ator,
    permissao,
    [achado.edificacaoId],
    SEM_ESTE_LOCAL,
    // No mesmo campo do local que não existe: a diferença contaria que este
    // existe num prédio que a pessoa não vê.
    "localId",
  );
  if (!(await localAberto(tx, localId))) {
    throw new RegraDeNegocio(LOCAL_ARQUIVADO, "localId");
  }
  return achado;
}

/** Os nomes de cima até o local, para cada um. */
export async function caminhos(
  tx: Transacao,
  localIds: string[],
): Promise<Map<string, string[]>> {
  if (localIds.length === 0) return new Map();
  const { rows } = await tx.execute(sql`
    with recursive acima as (
      select id as folha, pai_id, nome, 0 as nivel from ${local}
       where ${inArray(local.id, [...new Set(localIds)])}
      union all
      select a.folha, p.pai_id, p.nome, a.nivel + 1 from ${local} p
        join acima a on p.id = a.pai_id
    )
    select folha, array_agg(nome order by nivel desc) as nomes
      from acima group by folha`);
  return new Map(
    (rows as { folha: string; nomes: string[] }[]).map((r) => [
      r.folha,
      r.nomes,
    ]),
  );
}

/** Onde fica, por inteiro: o nome do local sozinho se repete entre prédios. */
export type Endereco = {
  unidade: string;
  edificacao: string;
  /** Do pavimento até o local. */
  caminho: string[];
};

export async function enderecos(
  tx: Transacao,
  localIds: string[],
): Promise<Map<string, Endereco>> {
  if (localIds.length === 0) return new Map();
  const nomes = await caminhos(tx, localIds);
  const linhas = await tx
    .select({
      id: local.id,
      unidade: unidade.nome,
      edificacao: edificacao.nome,
    })
    .from(local)
    .innerJoin(edificacao, eq(edificacao.id, local.edificacaoId))
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(inArray(local.id, [...new Set(localIds)]));
  return new Map(
    linhas.map(({ id, ...nomeados }) => [
      id,
      { ...nomeados, caminho: nomes.get(id) ?? [] },
    ]),
  );
}

export type Pedido = {
  chave: string;
  acao: "adicionar" | "servico" | "mover" | "importar";
  /** O local pedido; null no serviço. */
  destinoId: string | null;
  /** Tudo o que foi pedido, já lido e sempre montado na mesma ordem. */
  conteudo: unknown;
};

/** O envio anterior foi gravado, e o de agora pede outra coisa. */
export class JaGravado extends RegraDeNegocio {
  constructor() {
    super(
      "O primeiro envio já foi gravado, e estas mudanças não. Confira como ficou antes de enviar de novo.",
    );
  }
}

/** Chave própria para este uso, tirada do segredo do servidor. */
const resumoDoEnvio = (conteudo: unknown) =>
  resumoDe("equipamentos:resumo-do-envio", conteudo);

/**
 * O resultado gravado, se este pedido é a repetição de um já feito. A chave
 * usada em outro pedido não vale: responderia sucesso sem fazer nada, ou
 * falaria de um lugar que a pessoa não pode ver.
 */
export async function jaEnviado(tx: Transacao, ator: Ator, pedido: Pedido) {
  const [envio] = await tx
    .select()
    .from(envioDeEquipamentos)
    .where(eq(envioDeEquipamentos.chave, pedido.chave));
  if (!envio) return null;
  if (envio.acao !== pedido.acao || envio.atorUsuarioId !== ator.usuarioId) {
    throw new RegraDeNegocio("Recarregue a página e tente de novo.");
  }
  // Responder "gravado" a dados diferentes diria que valeu o que não valeu.
  if (
    envio.destinoId !== pedido.destinoId ||
    envio.resumo !== resumoDoEnvio(pedido.conteudo)
  ) {
    throw new JaGravado();
  }
  return envio;
}

export function guardarEnvio(
  tx: Transacao,
  ator: Ator,
  pedido: Pedido,
  ids: string[],
  codigos: string[],
) {
  const { conteudo, ...gravado } = pedido;
  return tx.insert(envioDeEquipamentos).values({
    ...gravado,
    resumo: resumoDoEnvio(conteudo),
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    ids,
    codigos,
  });
}

export const lerChave = (valor: unknown) =>
  lerId(valor, "Recarregue a página e tente de novo.");

/** Os equipamentos pedidos, todos ou nenhum, com a permissão conferida. */
export async function achar(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  ids: string[],
) {
  const achados = await tx
    .select()
    .from(equipamento)
    .where(inArray(equipamento.id, ids));
  if (achados.length !== ids.length) throw new RegraDeNegocio(SEM_ESTE);
  try {
    await exigirNasEdificacoes(
      tx,
      ator,
      permissao,
      achados.map((e) => e.edificacaoId),
    );
  } catch (erro) {
    // Só chega aqui quando a pessoa vê todos: um que ela não vê responde
    // SEM_ESTE antes, na primeira volta.
    if (erro instanceof AcessoNegado) {
      throw new SemPermissaoNoItem(erro.permissao);
    }
    throw erro;
  }
  return achados;
}

/** Um só, e como a tela o viu. */
export async function acharUm(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  id: string,
  versao: number,
) {
  const [um] = await achar(tx, ator, permissao, [id]);
  if (um.versao !== versao) throw new RegraDeNegocio(MUDOU);
  return um;
}

/**
 * Com tipo próprio: a tela relê a lista, e o retirado sai da seleção. A frase
 * leva o código, então não dá para reconhecê-la pelo texto.
 */
export class Retirado extends RegraDeNegocio {}

/** Quem chega aqui já vê todos da lista: dizer o código não conta nada. */
export function exigirNaoRetirado(
  lista: { situacao: string; codigo: string }[],
) {
  const retirados = lista
    .filter((e) => e.situacao === "retirado")
    // Sempre o mesmo primeiro: a lista vem do banco sem ordem.
    .sort((a, b) =>
      a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
    );
  if (retirados.length === 0) return;
  if (lista.length === 1) {
    throw new Retirado(
      "Este equipamento foi retirado de uso. Volte ao uso antes de mudar.",
    );
  }
  const [{ codigo }] = retirados;
  const outros = retirados.length - 1;
  throw new Retirado(
    outros === 0
      ? `${codigo} foi retirado de uso. Tire-o da seleção para continuar.`
      : `${codigo} e mais ${outros} foram retirados de uso. Tire-os da seleção para continuar.`,
  );
}

/**
 * Um só, para mexer nele: não pode estar retirado. A situação vem ANTES da
 * versão, porque retirar sobe a versão: a quem estava com a tela aberta,
 * "isto mudou" não diria o que houve, e "foi retirado" diz.
 */
export async function acharUmEmUso(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  id: string,
  versao: number,
) {
  const [um] = await achar(tx, ator, permissao, [id]);
  exigirNaoRetirado([um]);
  if (um.versao !== versao) throw new RegraDeNegocio(MUDOU);
  return um;
}

/** A linha do histórico de cada equipamento. */
export async function anotar(
  tx: Transacao,
  ator: Ator,
  acao: string,
  linhas: { equipamentoId: string; dados?: Record<string, unknown> }[],
) {
  if (linhas.length === 0) return;
  await tx.insert(equipamentoEvento).values(
    linhas.map((l) => ({
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao,
      ...l,
    })),
  );
}

/** Um registro de auditoria por ação, mesmo em lote. */
export function auditar(
  tx: Transacao,
  ator: Ator,
  ip: string,
  acao: Acao,
  ids: string[],
  dados?: Record<string, unknown>,
) {
  return registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo: "equipamento",
    alvoId: ids.length === 1 ? ids[0] : undefined,
    dados: ids.length === 1 ? dados : { ...dados, ids },
    ip,
  });
}
