import "server-only";
import { eq } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { user } from "./schema";

/**
 * A fila por conta: quem mexe em senha, sessão ou aparelho trava a linha da
 * conta, sempre antes de qualquer outra.
 */
export async function travarConta(tx: Transacao, usuarioId: string) {
  const [conta] = await tx
    .select()
    .from(user)
    .where(eq(user.id, usuarioId))
    .for("update");
  return conta;
}
