import "server-only";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { comContexto, type Transacao } from "@/db/cliente";
import { contextoDe } from "./equipe";
import { AcessoNegado, type Alcance, type Ator, pode } from "./pode";
import { RegraDeNegocio } from "./regra";
import { edificacao, unidade } from "./schema";
import { alcanceDaEdificacao } from "./servico";

/** Como o lugar chega do navegador: um id, de unidade **ou** de edificação. */
export type LugarPedido = {
  unidadeId?: string | null;
  edificacaoId?: string | null;
};

export const SEM_ESTE_LUGAR = "Este lugar não existe mais.";
export const LUGAR_ARQUIVADO = "Este lugar foi arquivado. Escolha outro.";

const recusa = (frase: string) => new RegraDeNegocio(frase, "onde");

function lerId(valor: unknown): string | null {
  if (valor === undefined || valor === null || valor === "") return null;
  if (!z.guid().safeParse(valor).success) throw recusa(SEM_ESTE_LUGAR);
  return (valor as string).toLowerCase();
}

/**
 * De um lugar já gravado (os dois ids) para o pedido (um só): a unidade de uma
 * edificação é lida de novo.
 */
export const pedidoDe = (l: {
  unidadeId: string | null;
  edificacaoId: string | null;
}): LugarPedido =>
  l.edificacaoId
    ? { edificacaoId: l.edificacaoId }
    : { unidadeId: l.unidadeId };

/**
 * O lugar pedido, lido do banco: a unidade de uma edificação nunca vem do
 * pedido. Sem nada, a empresa inteira. `arquivado` deixa passar o que está
 * fora de uso, para tirar um cargo de lá.
 */
export async function resolverLugar(
  tx: Transacao,
  ator: Ator,
  pedido: LugarPedido,
  { arquivado = false } = {},
): Promise<Alcance> {
  const unidadeId = lerId(pedido.unidadeId);
  const edificacaoId = lerId(pedido.edificacaoId);
  if (unidadeId && edificacaoId) throw recusa(SEM_ESTE_LUGAR);
  if (edificacaoId) {
    const alcance = await alcanceDaEdificacao(ator, edificacaoId, tx);
    if (!alcance) throw recusa(SEM_ESTE_LUGAR);
    const [linha] = await tx
      .select({ e: edificacao.arquivadoEm, u: unidade.arquivadoEm })
      .from(edificacao)
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(eq(edificacao.id, edificacaoId));
    if (!arquivado && (linha.e || linha.u)) throw recusa(LUGAR_ARQUIVADO);
    return alcance;
  }
  if (unidadeId) {
    const [linha] = await tx
      .select({ arquivadoEm: unidade.arquivadoEm })
      .from(unidade)
      .where(eq(unidade.id, unidadeId));
    if (!linha) throw recusa(SEM_ESTE_LUGAR);
    if (!arquivado && linha.arquivadoEm) throw recusa(LUGAR_ARQUIVADO);
  }
  return { unidadeId, edificacaoId: null };
}

export type UnidadeParaCargo = {
  id: string;
  nome: string;
  /** Falso: ela está na lista só para agrupar as edificações. */
  posso: boolean;
  edificacoes: { id: string; nome: string }[];
};

export type LugaresParaCargo = {
  empresaInteira: boolean;
  unidades: UnidadeParaCargo[];
};

/** Unidades e edificações em uso, na ordem da estrutura. */
export async function lugaresEmUso(tx: Transacao) {
  const unidades = await tx
    .select()
    .from(unidade)
    .orderBy(asc(unidade.ordem), asc(unidade.criadoEm), asc(unidade.id));
  const edificacoes = await tx
    .select()
    .from(edificacao)
    .orderBy(
      asc(edificacao.ordem),
      asc(edificacao.criadoEm),
      asc(edificacao.id),
    );
  return unidades
    .filter((u) => !u.arquivadoEm)
    .map((u) => ({
      id: u.id,
      nome: u.nome,
      edificacoes: edificacoes
        .filter((e) => e.unidadeId === u.id && !e.arquivadoEm)
        .map((e) => ({ id: e.id, nome: e.nome })),
    }));
}

async function onde(
  ator: Ator,
  posso: (lugar: Alcance) => boolean,
): Promise<LugaresParaCargo> {
  const unidades = await comContexto(contextoDe(ator), lugaresEmUso);
  return {
    empresaInteira: posso({ unidadeId: null, edificacaoId: null }),
    unidades: unidades.flatMap((u) => {
      const daUnidade = posso({ unidadeId: u.id, edificacaoId: null });
      const edificacoes = u.edificacoes.filter((e) =>
        posso({ unidadeId: u.id, edificacaoId: e.id } as Alcance),
      );
      return daUnidade || edificacoes.length > 0
        ? [{ id: u.id, nome: u.nome, posso: daUnidade, edificacoes }]
        : [];
    }),
  };
}

/** Onde quem pede dá e tira cargos. */
export async function lugaresOndeAtribuo(
  ator: Ator,
): Promise<LugaresParaCargo> {
  if (!pode(ator, "empresa.atribuir")) {
    throw new AcessoNegado("empresa.atribuir");
  }
  return onde(ator, (lugar) => pode(ator, "empresa.atribuir", lugar));
}

/**
 * O "Onde vale" de quem adiciona ou convida: isso é da empresa inteira, então
 * todo lugar em uso aparece. O que cada cargo permite vem de `ondePosso`, em
 * `listarCargosParaDar`.
 */
export async function lugaresParaAdicionar(
  ator: Ator,
): Promise<LugaresParaCargo> {
  if (
    !pode(ator, "brigada.cadastrar", {}) &&
    !pode(ator, "empresa.convidar", {})
  ) {
    throw new AcessoNegado("brigada.cadastrar");
  }
  return onde(ator, () => true);
}
