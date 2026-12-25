import { and, eq, or, type SQL, sql } from "drizzle-orm";
import { contem, type Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { edificacao } from "@/modulos/organizacoes/schema";

// Quem alcança o quê na regularização. Documento é sempre de um prédio: quem
// tem a permissão na empresa ou na unidade alcança os prédios de dentro.

export const VER = "regularizacao.ver" as const;
export const GERIR = "regularizacao.gerir" as const;

export const SEM_ESTE =
  "Este documento não está mais disponível. Recarregue a página.";
export const MUDOU =
  "Isto mudou enquanto você editava. Recarregue a página para ver como ficou.";
export const SEM_ESTE_PREDIO =
  "Esta edificação não está mais disponível. Recarregue a página.";

const alcanca = (ator: Ator, permissao: Permissao, lugar: Lugar) =>
  concessoesPara(ator, permissao).some((c) => contem(c, lugar));

/** Registra, edita, arquiva e reativa os documentos deste prédio. */
export const gereEm = (ator: Ator, lugar: Lugar) => alcanca(ator, GERIR, lugar);

/** Quem cuida também vê: não há como cuidar do que não se lê. */
export const veEm = (ator: Ator, lugar: Lugar) =>
  alcanca(ator, VER, lugar) || gereEm(ator, lugar);

/** Tem a área em algum lugar: para o menu e para recusar de saída. */
export const temRegularizacao = (ator: Ator) =>
  pode(ator, VER) || pode(ator, GERIR);

/**
 * A condição de banco para "os prédios que esta pessoa vê". Pede a tabela
 * `edificacao` na consulta. Undefined: todos. Falso: nenhum.
 */
export function prediosQueVejo(ator: Ator): SQL | undefined {
  const concessoes = [
    ...concessoesPara(ator, VER),
    ...concessoesPara(ator, GERIR),
  ];
  if (concessoes.some((c) => !c.unidadeId)) return undefined;
  if (concessoes.length === 0) return sql`false`;
  return or(
    ...concessoes.map((c) =>
      and(
        eq(edificacao.unidadeId, c.unidadeId as string),
        c.edificacaoId ? eq(edificacao.id, c.edificacaoId) : undefined,
      ),
    ),
  );
}
