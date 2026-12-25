import "server-only";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { apagarAparelhos } from "./aparelho";
import {
  TAMANHO_MAXIMO_DA_SENHA,
  TAMANHO_MINIMO_DA_SENHA,
} from "./regra-da-senha";
import { account, redefinicaoSenha, session, user } from "./schema";
import { novoToken } from "./token-de-link";

// Redefinir a senha do super admin, no servidor. Ele não recupera senha por
// e-mail: quem tomasse a caixa dele tomaria a plataforma.

export type Terminal = {
  perguntar(pergunta: string): Promise<string>;
  /** Sem mostrar o que é digitado. */
  perguntarEmSegredo(pergunta: string): Promise<string>;
  /** A entrada acabou (Ctrl+C ou Ctrl+D): quem demora deve parar. */
  encerrado?(): boolean;
  dizer(recado: string): void;
};

async function superAdminDe(email: string) {
  const [conta] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.email, email), eq(user.superAdmin, true)));
  return conta;
}

async function gravar(usuarioId: string, senha: string): Promise<boolean> {
  // O mesmo hash da biblioteca, que auth.ts não troca.
  const hash = await hashPassword(senha);
  return db.transaction(async (tx) => {
    const [conta] = await tx
      .select({ superAdmin: user.superAdmin })
      .from(user)
      .where(eq(user.id, usuarioId))
      .for("update");
    if (!conta?.superAdmin) return false;
    const trocadas = await tx
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(
        and(
          eq(account.userId, usuarioId),
          eq(account.providerId, "credential"),
        ),
      )
      .returning({ id: account.id });
    if (trocadas.length === 0) {
      await tx.insert(account).values({
        id: novoToken(),
        userId: usuarioId,
        accountId: usuarioId,
        providerId: "credential",
        password: hash,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    await tx
      .update(user)
      .set({ trocarSenha: false, updatedAt: new Date() })
      .where(eq(user.id, usuarioId));
    await tx.delete(session).where(eq(session.userId, usuarioId));
    await tx
      .delete(redefinicaoSenha)
      .where(eq(redefinicaoSenha.usuarioId, usuarioId));
    await apagarAparelhos(usuarioId, tx);
    await registrarAuditoria(tx, {
      organizacaoId: null,
      atorUsuarioId: usuarioId,
      acao: "superadmin.senha_redefinida",
      alvoTipo: "usuario",
      alvoId: usuarioId,
      dados: { origem: "comando no servidor" },
    });
    return true;
  });
}

/** O diálogo do comando. True se a senha foi trocada. */
export async function redefinirSenhaDoSuperAdmin(
  terminal: Terminal,
): Promise<boolean> {
  const email = (await terminal.perguntar("E-mail do super admin: "))
    .trim()
    .toLowerCase();
  const conta = await superAdminDe(email);
  if (!conta) {
    terminal.dizer("Não há super admin com esse e-mail. Nada foi alterado.");
    return false;
  }
  const senha = await terminal.perguntarEmSegredo("Senha nova: ");
  if (
    senha.length < TAMANHO_MINIMO_DA_SENHA ||
    senha.length > TAMANHO_MAXIMO_DA_SENHA
  ) {
    terminal.dizer(
      `A senha precisa ter de ${TAMANHO_MINIMO_DA_SENHA} a ${TAMANHO_MAXIMO_DA_SENHA} caracteres. Nada foi alterado.`,
    );
    return false;
  }
  if ((await terminal.perguntarEmSegredo("Repita a senha: ")) !== senha) {
    terminal.dizer("As senhas não conferem. Nada foi alterado.");
    return false;
  }
  const confirmacao = await terminal.perguntar(
    `Isto encerra todas as sessões da conta. Digite ${email} para confirmar: `,
  );
  if (confirmacao.trim().toLowerCase() !== email) {
    terminal.dizer("Não confirmado. Nada foi alterado.");
    return false;
  }
  const trocada = await gravar(conta.id, senha);
  terminal.dizer(
    trocada
      ? "Senha trocada. Sessões e aparelhos conhecidos foram apagados."
      : "A conta deixou de ser super admin. Nada foi alterado.",
  );
  return trocada;
}
