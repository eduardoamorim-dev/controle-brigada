import "server-only";
import { eq } from "drizzle-orm";
import { comContexto, db, type Transacao } from "@/db/cliente";
import { membro } from "./schema";

/**
 * True para quem foi suspenso e não está ativo em nenhuma empresa: essa conta
 * não abre sessão. Quem consulta passa a `tx` se já estiver em uma transação
 * (e perde o contexto de empresa que ela tinha).
 */
export function acessoSuspenso(
  usuarioId: string,
  executor: Transacao | typeof db = db,
): Promise<boolean> {
  return comContexto(
    { usuarioId },
    async (tx) => {
      const vinculos = await tx
        .select({ situacao: membro.situacao })
        .from(membro)
        .where(eq(membro.usuarioId, usuarioId));
      return (
        vinculos.some((v) => v.situacao === "suspenso") &&
        vinculos.every((v) => v.situacao === "suspenso")
      );
    },
    executor,
  );
}
