import "server-only";
import { and, eq } from "drizzle-orm";
import { db, type Transacao } from "@/db/cliente";
import { account, session, user } from "./schema";

// Entre conferir a senha e gravar a sessão, uma redefinição pode terminar, e a
// sessão de quem só sabe a senha antiga nasceria depois da limpeza. Por isso a
// entrada lê o hash antes e confere de novo depois, na mesma fila da
// redefinição: a trava da linha da conta. Essa trava vem sempre primeiro.

export async function travarConta(tx: Transacao, usuarioId: string) {
  const [conta] = await tx
    .select()
    .from(user)
    .where(eq(user.id, usuarioId))
    .for("update");
  return conta;
}

export async function hashDaConta(
  executor: typeof db | Transacao,
  usuarioId: string,
): Promise<string | null> {
  const [linha] = await executor
    .select({ hash: account.password })
    .from(account)
    .where(
      and(eq(account.userId, usuarioId), eq(account.providerId, "credential")),
    );
  return linha?.hash ?? null;
}

/** O hash em vigor para quem se identifica com este e-mail ou CPF. */
export async function hashDoLogin(
  login: string,
  porEmail: boolean,
): Promise<string | null> {
  const [linha] = await db
    .select({ hash: account.password })
    .from(account)
    .innerJoin(user, eq(user.id, account.userId))
    .where(
      and(
        eq(porEmail ? user.email : user.username, login),
        eq(account.providerId, "credential"),
      ),
    );
  return linha?.hash ?? null;
}

/**
 * Depois de criar a sessão: se a senha da conta não é mais a que foi conferida,
 * apaga a sessão e devolve false. Quem chama apaga o cookie.
 */
export async function manterSessao(
  usuarioId: string,
  token: string,
  hashConferido: string | null,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await travarConta(tx, usuarioId);
    const atual = await hashDaConta(tx, usuarioId);
    if (atual !== null && atual === hashConferido) return true;
    await tx.delete(session).where(eq(session.token, token));
    return false;
  });
}
