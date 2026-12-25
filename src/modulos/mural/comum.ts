import "server-only";
import { eq } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo } from "@/modulos/organizacoes/schema";

/** Onde a pessoa tem cargo, seja qual for a permissão dele. */
export const lugaresDosCargos = (tx: Transacao, ator: Pick<Ator, "membroId">) =>
  tx
    .select({
      unidadeId: atribuicaoCargo.unidadeId,
      edificacaoId: atribuicaoCargo.edificacaoId,
    })
    .from(atribuicaoCargo)
    .where(eq(atribuicaoCargo.membroId, ator.membroId));
