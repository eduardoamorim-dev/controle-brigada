import "server-only";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { db, type Transacao } from "@/db/cliente";
import { semNadaPreso } from "./pendencia";
import { confirmacaoEmail, redefinicaoSenha, user } from "./schema";

// Faxinas para uma tarefa diária, quando houver agendador (pg-boss). Nada aqui
// roda sozinho ainda.

export { apagarTentativasParadas } from "./limite";

export const DIAS_SEM_CONFIRMAR = 7;

/**
 * Links vencidos. Devolve quantos saíram. Os de confirmação de conta ainda não
 * confirmada ficam: cada um guarda a senha de um cadastro, e é por eles que o
 * reenvio sabe que houve mais de um. Saem junto com a conta, aos 7 dias.
 */
export async function apagarLinksVencidos(
  executor: typeof db | Transacao = db,
): Promise<number> {
  const apagados = await executor
    .delete(confirmacaoEmail)
    .where(
      and(
        lte(confirmacaoEmail.expiraEm, sql`now()`),
        sql`exists (select 1 from "user" u
          where u.id = ${confirmacaoEmail.usuarioId} and u.email_verified)`,
      ),
    )
    .returning({ usuarioId: confirmacaoEmail.usuarioId });
  const deSenha = await executor
    .delete(redefinicaoSenha)
    .where(lte(redefinicaoSenha.expiraEm, sql`now()`))
    .returning({ usuarioId: redefinicaoSenha.usuarioId });
  return apagados.length + deSenha.length;
}

/**
 * Contas criadas há mais de 7 dias que ninguém confirmou, sem nada preso a elas
 * (ver pendencia.ts) e sem link ainda valendo. Uma por vez, com a linha travada
 * para ninguém ganhar um vínculo no meio. Devolve quantas saíram.
 */
export async function apagarContasNaoConfirmadas(
  executor: typeof db | Transacao = db,
): Promise<number> {
  const antiga = sql`${user.createdAt} < now() - make_interval(days => ${DIAS_SEM_CONFIRMAR}::int)`;
  const candidatas = await executor
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.emailVerified, false), antiga));

  let apagadas = 0;
  for (const { id } of candidatas) {
    apagadas += await executor.transaction(async (tx) => {
      const [conta] = await tx
        .select()
        .from(user)
        .where(eq(user.id, id))
        .for("update");
      if (!conta || !(await semNadaPreso(tx, conta))) return 0;
      const [linkVivo] = await tx
        .select({ id: confirmacaoEmail.usuarioId })
        .from(confirmacaoEmail)
        .where(
          and(
            eq(confirmacaoEmail.usuarioId, id),
            gt(confirmacaoEmail.expiraEm, sql`now()`),
          ),
        )
        .limit(1);
      if (linkVivo) return 0;
      const linkDeSenha = await tx.$count(
        redefinicaoSenha,
        and(
          eq(redefinicaoSenha.usuarioId, id),
          gt(redefinicaoSenha.expiraEm, sql`now()`),
        ),
      );
      if (linkDeSenha) return 0;
      await tx.delete(user).where(eq(user.id, id));
      return 1;
    });
  }
  return apagadas;
}
