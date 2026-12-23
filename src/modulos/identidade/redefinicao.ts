import "server-only";
import { and, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db/cliente";
import { enviador } from "@/modulos/notificacoes/enviar";
import {
  emailDeRedefinicao,
  emailDeSenhaTrocada,
} from "@/modulos/notificacoes/mensagens";
import { apagarAparelhos } from "./aparelho";
import {
  account,
  confirmacaoEmail,
  redefinicaoSenha,
  session,
  user,
} from "./schema";
import { travarConta } from "./senha-em-vigor";
import { endereco, novoToken, resumoDoToken } from "./token-de-link";

// "Esqueci a minha senha". O link chega na caixa de entrada, então quem o usa
// provou que o e-mail é seu.

export const VALIDADE_DA_REDEFINICAO_S = 15 * 60;

/**
 * Conta só com CPF tem um endereço interno: é a que tem CPF e nunca confirmou
 * e-mail. A senha dela é redefinida pelo chefe (ainda por fazer), e nada aqui a
 * confirma. O super admin também não: a senha dele se redefine no servidor
 * (pnpm superadmin:senha).
 *
 * Conta nunca confirmada e sem CPF passa: o link prova a posse do e-mail.
 */
export function redefinePorEmail(conta: {
  username: string | null;
  emailVerified: boolean;
  superAdmin?: boolean | null;
}): boolean {
  return !conta.superAdmin && (conta.emailVerified || !conta.username);
}

/** Um link novo, se o e-mail tem uma conta que se redefine assim. */
async function novoLink(email: string): Promise<string | null> {
  const [conta] = await db.select().from(user).where(eq(user.email, email));
  if (!conta || !redefinePorEmail(conta)) return null;
  const token = novoToken();
  await db.insert(redefinicaoSenha).values({
    tokenHash: resumoDoToken(token),
    usuarioId: conta.id,
    expiraEm: sql`now() + make_interval(secs => ${VALIDADE_DA_REDEFINICAO_S}::int)`,
  });
  return endereco("/nova-senha", token);
}

export async function enviarLinkDeSenha(email: string): Promise<void> {
  const url = await novoLink(email);
  if (url) await enviador.enviar(emailDeRedefinicao(email, url));
}

/** Só para scripts/link-de-senha.ts, em desenvolvimento: não envia nada. */
export const linkParaNovaSenha = novoLink;

const valendo = (token: string) =>
  and(
    eq(redefinicaoSenha.tokenHash, resumoDoToken(token)),
    gt(redefinicaoSenha.expiraEm, sql`now()`),
  );

/** Não consome. */
export async function linkDeSenhaVale(token: string): Promise<boolean> {
  const [link] = await db
    .select({
      username: user.username,
      emailVerified: user.emailVerified,
      superAdmin: user.superAdmin,
    })
    .from(redefinicaoSenha)
    .innerJoin(user, eq(user.id, redefinicaoSenha.usuarioId))
    .where(valendo(token));
  return Boolean(link) && redefinePorEmail(link);
}

/**
 * Gasta o link e grava a senha, tudo de uma vez: confirma o e-mail, encerra as
 * sessões, esquece os aparelhos e mata os links pendentes. Null se o link não
 * vale mais.
 */
export async function redefinirSenha(token: string, hashDaSenha: string) {
  return db.transaction(async (tx) => {
    const [link] = await tx
      .select({ usuarioId: redefinicaoSenha.usuarioId })
      .from(redefinicaoSenha)
      .where(valendo(token));
    if (!link) return null;
    const { usuarioId } = link;
    // A conta primeiro, como na confirmação.
    const conta = await travarConta(tx, usuarioId);
    if (!conta || !redefinePorEmail(conta)) return null;
    const gasto = await tx
      .delete(redefinicaoSenha)
      .where(valendo(token))
      .returning({ usuarioId: redefinicaoSenha.usuarioId });
    if (gasto.length === 0) return null;

    const trocadas = await tx
      .update(account)
      .set({ password: hashDaSenha, updatedAt: new Date() })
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
        password: hashDaSenha,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    // Nunca confirmada: o nome é o do cadastro mais recente, e não o de quem
    // chegou primeiro.
    // PENDÊNCIA: o mais recente pode ser o de um terceiro. Quando houver edição
    // de perfil, deixar a pessoa conferir o nome.
    const [pendente] = await tx
      .select({ nome: confirmacaoEmail.nome })
      .from(confirmacaoEmail)
      .where(
        and(
          eq(confirmacaoEmail.usuarioId, usuarioId),
          isNotNull(confirmacaoEmail.nome),
        ),
      )
      .orderBy(desc(confirmacaoEmail.criadoEm))
      .limit(1);
    await tx
      .update(user)
      .set({
        ...(pendente?.nome ? { name: pendente.nome } : {}),
        emailVerified: true,
        trocarSenha: false,
        updatedAt: new Date(),
      })
      .where(eq(user.id, usuarioId));
    await tx
      .delete(redefinicaoSenha)
      .where(eq(redefinicaoSenha.usuarioId, usuarioId));
    await tx
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.usuarioId, usuarioId));
    await tx.delete(session).where(eq(session.userId, usuarioId));
    await apagarAparelhos(usuarioId, tx);
    return { email: conta.email, username: conta.username };
  });
}

export async function avisarSenhaTrocada(email: string): Promise<void> {
  await enviador.enviar(
    emailDeSenhaTrocada(email, endereco("/esqueci-a-senha")),
  );
}
