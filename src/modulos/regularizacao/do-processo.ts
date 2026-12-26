import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { processoDeRegularizacao as processo } from "./schema";

// Num arquivo só dele porque os processos usam as operações de documento, e as
// operações precisam do processo: assim nenhum dos dois importa o outro em roda.

export const SEM_ESTE_PROCESSO =
  "Este processo não está mais disponível. Recarregue a página.";

/** O processo com o lugar do prédio, ou nada. Para o que se pendura nele. */
export async function doProcesso(tx: Transacao, id: string) {
  const [achado] = await tx
    .select({
      p: processo,
      unidadeId: edificacao.unidadeId,
      predioArquivado: sql<boolean>`${edificacao.arquivadoEm} is not null or ${unidade.arquivadoEm} is not null`,
    })
    .from(processo)
    .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(eq(processo.id, id));
  return (
    achado && {
      ...achado,
      lugar: {
        unidadeId: achado.unidadeId,
        edificacaoId: achado.p.edificacaoId,
      },
    }
  );
}
