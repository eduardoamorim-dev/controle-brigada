import type { Acao } from "@/modulos/auditoria/catalogo";
import "server-only";
import { eq, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { esquecerLeituras } from "@/modulos/comum/leitura-dividida";
import { naFila } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  atribuicaoCargo,
  type edificacao,
  membro,
  permissaoAvulsa,
  type unidade,
} from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { chaveDoNome, LISTA_MUDOU } from "./regras";
import type { local } from "./schema";

export const EDITAR = "empresa.estrutura" as const;

/**
 * Toda gravação da estrutura passa por aqui: a `naFila` e, depois do commit, a
 * retirada das leituras em curso, para quem gravou não receber a árvore de
 * antes. Tirar antes, ou de dentro da transação, não serve: outra leitura velha
 * começaria no meio.
 */
export function naEstrutura<T>(
  ator: Ator,
  operacao: (tx: Transacao, atual: Ator) => Promise<T>,
): Promise<T> {
  return naFila(ator, operacao).finally(() =>
    esquecerLeituras(ator.organizacaoId),
  );
}

const sumiu = (oQue: string) =>
  `${oQue} não está mais disponível. Recarregue a página.`;

/** Serve para o que não existe e para o que é de outra empresa. */
export const semEsta = {
  unidade: sumiu("Esta unidade"),
  edificacao: sumiu("Esta edificação"),
  local: sumiu("Este local"),
} as const;

export function lerId(valor: string, mensagem: string): string {
  if (!z.guid().safeParse(valor).success) throw new RegraDeNegocio(mensagem);
  return valor;
}

/**
 * Recusa de saída quem não cuida da estrutura em lugar nenhum, antes de gastar
 * processamento com o que mandou. O lugar certo é conferido depois.
 */
export function exigirEmAlgumLugar(ator: Ator) {
  if (!ator.concessoes.some((c) => c.permissao === EDITAR)) {
    throw new AcessoNegado(EDITAR);
  }
}

/** Contar e gravar na mesma fila da empresa: dois envios não passam juntos. */
export async function exigirTeto(
  tx: Transacao,
  tabela: typeof unidade | typeof edificacao | typeof local,
  { novos, maximo, onde }: { novos: number; maximo: number; onde?: SQL },
  mensagem: string,
) {
  if ((await tx.$count(tabela, onde)) + novos > maximo) {
    throw new RegraDeNegocio(mensagem);
  }
}

/** Precisa poder cuidar desta edificação, onde quer que ela esteja. */
export async function exigirNaEdificacao(
  tx: Transacao,
  ator: Ator,
  edificacaoId: string,
) {
  const alcance = await alcanceDaEdificacao(ator, edificacaoId, tx);
  if (!alcance) throw new RegraDeNegocio(semEsta.edificacao);
  exigir(ator, EDITAR, alcance);
}

export function auditar(
  tx: Transacao,
  ator: Ator,
  ip: string,
  acao: Acao,
  alvoTipo: "unidade" | "edificacao" | "local",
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

export { exigirSemEquipamentoEmUso } from "@/modulos/equipamentos/bloqueio";

export type SoAqui = {
  /** A unidade em que o lugar está (nela mesma, o próprio id). */
  unidadeId: string;
  edificacaoId?: string;
  pessoas: number;
};

/**
 * Para cada unidade e edificação, quantas pessoas têm cargo ou permissão só ali
 * dentro, e ficam sem acesso se o lugar for arquivado. Suspensos não contam.
 */
export async function contarSoAqui(
  tx: Transacao,
): Promise<Map<string, SoAqui>> {
  const concessoes = [];
  for (const tabela of [atribuicaoCargo, permissaoAvulsa]) {
    concessoes.push(
      ...(await tx
        .select({
          membroId: tabela.membroId,
          unidadeId: tabela.unidadeId,
          edificacaoId: tabela.edificacaoId,
        })
        .from(tabela)
        .innerJoin(membro, eq(membro.id, tabela.membroId))
        .where(ne(membro.situacao, "suspenso"))),
    );
  }
  const porPessoa = new Map<string, typeof concessoes>();
  for (const c of concessoes) {
    const dela = porPessoa.get(c.membroId);
    if (dela) dela.push(c);
    else porPessoa.set(c.membroId, [c]);
  }
  const total = new Map<string, SoAqui>();
  const somar = (id: string, lugar: Omit<SoAqui, "pessoas">) =>
    total.set(id, { ...lugar, pessoas: (total.get(id)?.pessoas ?? 0) + 1 });
  for (const dela of porPessoa.values()) {
    const [{ unidadeId, edificacaoId }] = dela;
    if (!unidadeId || !dela.every((c) => c.unidadeId === unidadeId)) continue;
    somar(unidadeId, { unidadeId });
    if (edificacaoId && dela.every((c) => c.edificacaoId === edificacaoId)) {
      somar(edificacaoId, { unidadeId, edificacaoId });
    }
  }
  return total;
}

type Irmao = { id: string; nome: string; arquivadoEm: Date | null };

/** Dois irmãos à vista com o mesmo nome não se distinguem na ronda. */
export function exigirNomesLivres(
  irmaos: Irmao[],
  nomes: string[],
  recusa: (nome: string) => string,
  {
    menos,
    campo = "nome",
  }: {
    menos?: string /** Null: não é de um campo. */;
    campo?: string | null;
  } = {},
) {
  const usados = new Set(
    irmaos
      .filter((i) => !i.arquivadoEm && i.id !== menos)
      .map((i) => chaveDoNome(i.nome)),
  );
  for (const nome of nomes) {
    if (usados.has(chaveDoNome(nome))) {
      throw new RegraDeNegocio(recusa(nome), campo ?? undefined);
    }
  }
}

export const proximaOrdem = (irmaos: { ordem: number }[]) =>
  irmaos.reduce((maior, i) => Math.max(maior, i.ordem + 1), 0);

/**
 * As posições que mudam entre os irmãos à vista. `irmaos` vem na ordem atual. O
 * que foi criado enquanto a pessoa ordenava vai para o fim; o que saiu é
 * ignorado.
 */
export function novaOrdem(
  irmaos: (Irmao & { ordem: number })[],
  pedidos: string[],
): { id: string; ordem: number }[] {
  // Conjuntos: a lista pedida vem do navegador e pode ser enorme.
  const aVista = new Set(irmaos.filter((i) => !i.arquivadoEm).map((i) => i.id));
  const conhecidos = [...new Set(pedidos)].filter((id) => aVista.has(id));
  if (conhecidos.length === 0) throw new RegraDeNegocio(LISTA_MUDOU);
  for (const id of conhecidos) aVista.delete(id);
  const resto = [...aVista];
  const atual = new Map(irmaos.map((i) => [i.id, i.ordem]));
  return [...conhecidos, ...resto]
    .map((id, ordem) => ({ id, ordem }))
    .filter((novo) => atual.get(novo.id) !== novo.ordem);
}

/**
 * Um comando só, para a fila da empresa não ficar presa em milhares de idas ao
 * banco.
 */
export async function gravarOrdem(
  tx: Transacao,
  tabela: typeof unidade | typeof edificacao | typeof local,
  ordens: { id: string; ordem: number }[],
) {
  const ids = sql.param(ordens.map((o) => o.id));
  const posicoes = sql.param(ordens.map((o) => o.ordem));
  await tx.execute(sql`
    update ${tabela} as t set ordem = n.ordem
      from unnest(${ids}::uuid[], ${posicoes}::int[]) as n(id, ordem)
     where t.id = n.id`);
}
