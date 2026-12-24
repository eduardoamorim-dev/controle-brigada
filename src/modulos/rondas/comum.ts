import type { Acao } from "@/modulos/auditoria/catalogo";
import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { equipamento } from "@/modulos/equipamentos/schema";
import { local } from "@/modulos/estrutura/schema";
import { temControle } from "@/modulos/identidade/caracteres";
import { user } from "@/modulos/identidade/schema";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import {
  AcessoNegado,
  type Ator,
  concessoesPara,
  exigir,
  pode,
} from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, membro } from "@/modulos/organizacoes/schema";
import {
  alcanceDaEdificacao,
  concessoesDosMembros,
} from "@/modulos/organizacoes/servico";

export const SEM_ESTE = "Isto não está mais disponível. Recarregue a página.";
export const MUDOU =
  "Isto mudou enquanto você editava. Recarregue a página para ver como ficou.";
export const RECARREGUE = "Recarregue a página e tente de novo.";

export function lerId(valor: unknown, mensagem = RECARREGUE) {
  const lido = z.guid().safeParse(valor);
  if (!lido.success) throw new RegraDeNegocio(mensagem);
  return lido.data;
}

/**
 * Texto digitado: quebra de linha vira espaço, o resto dos caracteres de
 * controle é recusado. Vazio só passa se o mínimo for zero.
 */
export function lerTexto(
  valor: unknown,
  {
    min = 0,
    max,
    recado,
    campo,
  }: {
    min?: number;
    max: number;
    recado: string;
    campo?: string;
  },
): string {
  const limpo =
    typeof valor === "string"
      ? valor.replace(/\s*[\r\n]+\s*/g, " ").trim()
      : "";
  if (limpo.length < min || limpo.length > max || temControle(limpo)) {
    throw new RegraDeNegocio(recado, campo);
  }
  return limpo;
}

export function exigirEmAlgumLugar(ator: Ator, permissao: Permissao) {
  if (!pode(ator, permissao)) throw new AcessoNegado(permissao);
}

/** "O que esta pessoa alcança", para consultas que juntam `edificacao`. */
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

export async function podeNa(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  edificacaoId: string,
) {
  const alcance = await alcanceDaEdificacao(ator, edificacaoId, tx);
  return Boolean(alcance && pode(ator, permissao, alcance));
}

/**
 * O equipamento onde a pessoa quer agir. Quem não vê o lugar ouve que não
 * existe; quem vê e não pode fazer isto ouve que não pode.
 */
export async function acharEquipamento(
  tx: Transacao,
  ator: Ator,
  id: string,
  ver: Permissao,
  fazer: Permissao,
) {
  const [achado] = await tx
    .select()
    .from(equipamento)
    .where(eq(equipamento.id, id));
  const alcance =
    achado && (await alcanceDaEdificacao(ator, achado.edificacaoId, tx));
  if (!alcance || !(pode(ator, ver, alcance) || pode(ator, fazer, alcance))) {
    throw new RegraDeNegocio(SEM_ESTE);
  }
  exigir(ator, fazer, alcance);
  return achado;
}

/** O pavimento (local de primeiro nível) de cada local. */
export async function pavimentos(
  tx: Transacao,
  localIds: string[],
): Promise<Map<string, { id: string; nome: string }>> {
  if (localIds.length === 0) return new Map();
  const { rows } = await tx.execute(sql`
    with recursive acima as (
      select id as folha, id, pai_id, nome from ${local}
       where ${inArray(local.id, [...new Set(localIds)])}
      union all
      select a.folha, p.id, p.pai_id, p.nome from ${local} p
        join acima a on p.id = a.pai_id
    )
    select folha, id, nome from acima where pai_id is null`);
  return new Map(
    (rows as { folha: string; id: string; nome: string }[]).map((r) => [
      r.folha,
      { id: r.id, nome: r.nome },
    ]),
  );
}

/**
 * Os membros ativos que têm a permissão em cada edificação. Membros e cargos se
 * leem uma vez, não a cada prédio: a tela da ronda pergunta a cada poucos
 * segundos.
 */
export async function quemPodeNos(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  edificacaoIds: Iterable<string>,
) {
  const ativos = await tx
    .select({ id: membro.id })
    .from(membro)
    .where(eq(membro.situacao, "ativo"));
  const concessoes = await concessoesDosMembros(tx);
  const porPredio = new Map<string, Set<string>>();
  for (const id of new Set(edificacaoIds)) {
    const alcance = await alcanceDaEdificacao(ator, id, tx);
    porPredio.set(
      id,
      new Set(
        ativos
          .map((m) => m.id)
          .filter(
            (m) =>
              alcance &&
              pode(
                { ...ator, membroId: m, concessoes: concessoes.get(m) ?? [] },
                permissao,
                alcance,
              ),
          ),
      ),
    );
  }
  return porPredio;
}

export async function quemPode(
  tx: Transacao,
  ator: Ator,
  permissao: Permissao,
  edificacaoId: string,
): Promise<Set<string>> {
  const porPredio = await quemPodeNos(tx, ator, permissao, [edificacaoId]);
  return porPredio.get(edificacaoId) ?? new Set();
}

/** Nome por usuário; quem usa confere antes se a pessoa pode ver nomes. */
export async function nomesDosUsuarios(tx: Transacao, usuarioIds: string[]) {
  if (usuarioIds.length === 0) return new Map<string, string>();
  const linhas = await tx
    .select({ id: user.id, nome: membro.nome, daConta: user.name })
    .from(user)
    .leftJoin(
      membro,
      and(
        eq(membro.usuarioId, user.id),
        sql`${membro.organizacaoId} = app_organizacao_id()`,
      ),
    )
    .where(inArray(user.id, [...new Set(usuarioIds)]));
  return new Map(linhas.map((l) => [l.id, l.nome ?? l.daConta]));
}

/** Uma linha de auditoria. Texto livre não entra em `dados`. */
export function auditar(
  tx: Transacao,
  ator: Ator,
  ip: string,
  acao: Acao,
  alvoTipo: string,
  alvoId: string | undefined,
  dados?: Record<string, unknown>,
) {
  return registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo,
    alvoId,
    dados,
    ip,
  });
}

export type NaArvore = {
  pavimentoId: string;
  pavimento: string;
  /** Do pavimento até o local. */
  caminho: string[];
  /** A posição na estrutura: prédio, pavimento e o que está dentro. */
  ordem: number;
};

/** Os prédios e os locais deles, na ordem em que a estrutura os mostra. */
export async function arvore(tx: Transacao, edificacaoIds: string[]) {
  const ids = [...new Set(edificacaoIds)];
  const locais = new Map<string, NaArvore>();
  if (ids.length === 0) {
    return { locais, predios: new Map<string, { nome: string }>() };
  }
  const predios = await tx
    .select({ id: edificacao.id, nome: edificacao.nome })
    .from(edificacao)
    .where(inArray(edificacao.id, ids))
    .orderBy(edificacao.ordem, edificacao.criadoEm, edificacao.id);
  const linhas = await tx
    .select()
    .from(local)
    .where(inArray(local.edificacaoId, ids))
    .orderBy(local.ordem, local.criadoEm, local.id);
  const filhos = Map.groupBy(linhas, (l) => l.paiId ?? l.edificacaoId);
  let ordem = 0;
  const descer = (chave: string, acima?: { id: string; caminho: string[] }) => {
    for (const l of filhos.get(chave) ?? []) {
      const pavimentoId = acima?.id ?? l.id;
      const caminho = [...(acima?.caminho ?? []), l.nome];
      ordem += 1;
      locais.set(l.id, {
        pavimentoId,
        pavimento: caminho[0],
        caminho,
        ordem,
      });
      descer(l.id, { id: pavimentoId, caminho });
    }
  };
  for (const p of predios) descer(p.id);
  return { locais, predios: new Map(predios.map((p) => [p.id, p])) };
}
