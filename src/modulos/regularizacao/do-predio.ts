import "server-only";
import { asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { edificacao } from "@/modulos/organizacoes/schema";
import { gereEm, temRegularizacao, veEm } from "./comum";
import { type ExigenciaNaLista, exigenciasDosProcessos } from "./exigencias";
import {
  SITUACOES_ABERTAS,
  type SituacaoDoProcesso,
  type TipoDeProcesso,
} from "./regras";
import { processoDeRegularizacao as processo } from "./schema";
import { type VistoriaNaLista, vistoriasDosProcessos } from "./vistorias";

// As abas Exigências e Vistorias da ficha do prédio: o que as janelas dos
// processos mostram uma por uma, aqui de todos os processos do prédio de uma
// vez. O prédio tem no máximo cinquenta processos, então vai tudo.

export type GrupoDoProcesso<Item> = {
  processo: {
    id: string;
    tipo: TipoDeProcesso;
    situacao: SituacaoDoProcesso;
    protocolo: string | null;
    arquivado: boolean;
  };
  itens: Item[];
};

export type DoPredio<Item> = {
  /** A pessoa cuida da regularização deste prédio (vale para todos os grupos). */
  gerir: boolean;
  /**
   * Um grupo por processo do prédio, mesmo sem item e mesmo arquivado, na
   * ordem da lista de processos: os em aberto primeiro, o mais novo na frente.
   */
  grupos: GrupoDoProcesso<Item>[];
};

/**
 * Null: id torto, prédio inexistente, de outra empresa ou cuja regularização a
 * pessoa não vê, tudo igual.
 */
async function doPredio<Item>(
  ator: Ator,
  edificacaoId: string,
  itensDe: (tx: Transacao, ids: string[]) => Promise<Map<string, Item[]>>,
): Promise<DoPredio<Item> | null> {
  if (!temRegularizacao(ator) || !ehId(edificacaoId)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [predio] = await tx
      .select({ id: edificacao.id, unidadeId: edificacao.unidadeId })
      .from(edificacao)
      .where(eq(edificacao.id, edificacaoId));
    if (!predio) return null;
    const lugar = { unidadeId: predio.unidadeId, edificacaoId: predio.id };
    if (!veEm(ator, lugar)) return null;
    const processos = await tx
      .select()
      .from(processo)
      .where(eq(processo.edificacaoId, predio.id))
      .orderBy(
        sql`(${isNull(processo.arquivadoEm)} and ${inArray(processo.situacao, [...SITUACOES_ABERTAS])}) desc`,
        desc(processo.criadoEm),
        asc(processo.id),
      );
    const itens = await itensDe(
      tx,
      processos.map((p) => p.id),
    );
    return {
      gerir: gereEm(ator, lugar),
      grupos: processos.map((p) => ({
        processo: {
          id: p.id,
          tipo: p.tipo as TipoDeProcesso,
          situacao: p.situacao as SituacaoDoProcesso,
          protocolo: p.protocolo,
          arquivado: Boolean(p.arquivadoEm),
        },
        itens: itens.get(p.id) ?? [],
      })),
    };
  });
}

export const exigenciasDoPredio = (
  ator: Ator,
  edificacaoId: string,
): Promise<DoPredio<ExigenciaNaLista> | null> =>
  doPredio(ator, edificacaoId, exigenciasDosProcessos);

export const vistoriasDoPredio = (
  ator: Ator,
  edificacaoId: string,
): Promise<DoPredio<VistoriaNaLista> | null> =>
  doPredio(ator, edificacaoId, vistoriasDosProcessos);
