import "server-only";
import { and, eq } from "drizzle-orm";
import { db, type Transacao } from "@/db/cliente";
import { acessoSuspenso } from "@/modulos/organizacoes/acesso-suspenso";
import { lembrarAparelho } from "./aparelho";
import { account, session, user } from "./schema";
import { travarConta } from "./trava-da-conta";

export { travarConta };

// Entre conferir a senha e gravar a sessão, uma redefinição pode terminar, e a
// sessão de quem só sabe a senha antiga nasceria depois da limpeza. Por isso a
// entrada lê o hash antes e confere de novo depois, na mesma fila da
// redefinição: a trava da linha da conta. Essa trava vem sempre primeiro.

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
 * apaga a sessão. Se é, lembra o aparelho sob a mesma trava, para uma
 * redefinição não terminar entre as duas coisas. `aparelho` é o novo valor do
 * cookie; quem chama grava ou apaga os cookies.
 */
export async function manterSessao(
  usuarioId: string,
  token: string,
  hashConferido: string | null,
  aparelhos: string[],
): Promise<{ continua: boolean; aparelho: string | null }> {
  return db.transaction(async (tx) => {
    await travarConta(tx, usuarioId);
    const atual = await hashDaConta(tx, usuarioId);
    // Suspenso responde como senha errada, e a conferência vem sob a trava da
    // conta, a mesma que a suspensão segura.
    if (
      atual === null ||
      atual !== hashConferido ||
      (await acessoSuspenso(usuarioId, tx))
    ) {
      await tx.delete(session).where(eq(session.token, token));
      return { continua: false, aparelho: null };
    }
    // Falhar ao lembrar não derruba a entrada: o savepoint desfaz só isso.
    try {
      const valor = await lembrarAparelho(usuarioId, aparelhos, tx);
      return { continua: true, aparelho: valor };
    } catch (erro) {
      const tipo = erro instanceof Error ? erro.name : "desconhecido";
      console.error(`[aparelho] não foi possível lembrar (${tipo})`);
      return { continua: true, aparelho: null };
    }
  });
}
