import "server-only";
import { eq } from "drizzle-orm";
import { comContexto, type db, type Transacao } from "@/db/cliente";
import { membro } from "@/modulos/organizacoes/schema";
import type { user } from "./schema";

/**
 * Cadastro que ninguém confirmou e não tem nada preso a ele. Só esses aceitam
 * um novo cadastro por cima e podem ser apagados pela limpeza. Conta de CPF,
 * com senha provisória, super admin ou com empresa fica de fora.
 *
 * Os vínculos estão sob isolamento por empresa: sem dizer ao banco quem é a
 * pessoa, a consulta não acharia nenhum, e a conta pareceria livre.
 */
export async function semNadaPreso(
  executor: typeof db | Transacao,
  conta: typeof user.$inferSelect,
): Promise<boolean> {
  if (conta.emailVerified || conta.username) return false;
  if (conta.trocarSenha || conta.superAdmin) return false;
  return comContexto(
    { usuarioId: conta.id },
    async (tx) => {
      const vinculos = await tx
        .select({ id: membro.id })
        .from(membro)
        .where(eq(membro.usuarioId, conta.id))
        .limit(1);
      return vinculos.length === 0;
    },
    executor,
  );
}
