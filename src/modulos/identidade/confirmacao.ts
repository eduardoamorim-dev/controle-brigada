import "server-only";
import { and, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db, type Transacao } from "@/db/cliente";
import { enviador } from "@/modulos/notificacoes/enviar";
import {
  emailDeConfirmacao,
  emailDeTentativaDeCadastro,
} from "@/modulos/notificacoes/mensagens";
import { apagarAparelhos } from "./aparelho";
import { account, confirmacaoEmail, session, user } from "./schema";
import { endereco, novoToken, resumoDoToken } from "./token-de-link";

// Abrir o link confirma o e-mail, sem pedir senha. Cada cadastro pendente leva
// o próprio nome e o hash da própria senha junto do próprio link. Com um só
// cadastro, é essa senha que passa a valer. Com mais de um, nenhuma vale: quem
// tem a caixa de entrada cria a própria.

export const VALIDADE_DO_LINK_S = 60 * 60 * 24;
/** Só link mais novo que isto, no navegador do cadastro, já abre a sessão. */
export const ENTRA_DIRETO_ATE_S = 60 * 60;
export const PENDENTES_POR_CONTA = 5;

export type Credencial = {
  nome: string;
  hashDaSenha: string;
  /** Null quando o cadastro não deixou marca no navegador. */
  cadastroHash: string | null;
};

/**
 * Trava a conta enquanto ela não está confirmada. Emitir e consumir link fazem
 * fila aqui, sempre nesta ordem: a conta primeiro.
 */
async function travarPendente(tx: Transacao, usuarioId: string) {
  const [conta] = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, usuarioId), eq(user.emailVerified, false)))
    .for("update");
  return Boolean(conta);
}

const quantosPendentes = (tx: Transacao, usuarioId: string) =>
  tx.$count(confirmacaoEmail, eq(confirmacaoEmail.usuarioId, usuarioId));

/**
 * Apaga o link repetido (de reenvio) mais antigo: a senha dele continua
 * guardada no outro. False se não há repetido.
 */
async function apagarCopia(tx: Transacao, usuarioId: string): Promise<boolean> {
  const { rowCount } = await tx.execute(sql`
    DELETE FROM confirmacao_email WHERE token_hash = (
      SELECT c.token_hash FROM confirmacao_email c
      WHERE c.usuario_id = ${usuarioId} AND EXISTS (
        SELECT 1 FROM confirmacao_email o
        WHERE o.usuario_id = c.usuario_id
          AND o.hash_senha = c.hash_senha
          AND o.token_hash <> c.token_hash
      )
      ORDER BY c.criado_em LIMIT 1
    )
  `);
  return Boolean(rowCount);
}

/**
 * O e-mail de um cadastro novo não saiu. A senha dele fica guardada se couber
 * no teto; se não couber, sai uma cópia ou a própria linha, nunca um link que
 * pode ter chegado.
 */
async function caberNoTeto(usuarioId: string, tokenHash: string) {
  await db.transaction(async (tx) => {
    if (!(await travarPendente(tx, usuarioId))) return;
    if ((await quantosPendentes(tx, usuarioId)) <= PENDENTES_POR_CONTA) return;
    if (await apagarCopia(tx, usuarioId)) return;
    await tx
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.tokenHash, tokenHash));
  });
}

/**
 * Guarda um cadastro pendente e devolve o link dele. Null se a conta já foi
 * confirmada ou se não há vaga. Com `vaiSerEnviado`, quem chama apara o teto
 * depois de o envio dar certo; quem não vai receber e-mail nunca tira a senha
 * de ninguém.
 */
async function guardarPendente(
  usuarioId: string,
  { nome, hashDaSenha, cadastroHash }: Credencial,
  vaiSerEnviado: boolean,
): Promise<{ url: string; tokenHash: string } | null> {
  const token = novoToken();
  const guardado = await db.transaction(async (tx) => {
    if (!(await travarPendente(tx, usuarioId))) return false;
    if (!vaiSerEnviado) {
      const ocupadas = await quantosPendentes(tx, usuarioId);
      // Só há lugar se sobrar uma cópia; senão, fica como está.
      if (ocupadas >= PENDENTES_POR_CONTA) {
        if (!(await apagarCopia(tx, usuarioId))) return false;
      }
    }
    await tx.insert(confirmacaoEmail).values({
      tokenHash: resumoDoToken(token),
      cadastroHash,
      usuarioId,
      nome,
      hashSenha: hashDaSenha,
      expiraEm: sql`now() + make_interval(secs => ${VALIDADE_DO_LINK_S}::int)`,
    });
    return true;
  });
  return guardado
    ? {
        url: endereco("/confirmar-email", token),
        tokenHash: resumoDoToken(token),
      }
    : null;
}

/** Passou do teto: saem os mais antigos. */
async function apararPendentes(usuarioId: string): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await travarPendente(tx, usuarioId))) return;
    await tx.execute(sql`
      DELETE FROM confirmacao_email WHERE token_hash IN (
        SELECT token_hash FROM confirmacao_email
        WHERE usuario_id = ${usuarioId}
        ORDER BY criado_em DESC
        OFFSET ${PENDENTES_POR_CONTA}
      )
    `);
  });
}

/**
 * Grava o cadastro pendente já, e devolve o envio para depois. `copia`: é um
 * reenvio, com senha já guardada em outro lugar. Se o provedor recusar, a linha
 * sai, para falhas seguidas não expulsarem um link que chegou.
 */
export async function prepararLinkDeConfirmacao(
  conta: { id: string; email: string },
  credencial: Credencial,
  { copia = false } = {},
): Promise<() => Promise<void>> {
  const link = await guardarPendente(conta.id, credencial, true);
  return async () => {
    if (!link) return;
    try {
      await enviador.enviar(emailDeConfirmacao(conta.email, link.url));
    } catch (erro) {
      if (copia) {
        await db
          .delete(confirmacaoEmail)
          .where(eq(confirmacaoEmail.tokenHash, link.tokenHash));
      } else {
        await caberNoTeto(conta.id, link.tokenHash);
      }
      throw erro;
    }
    await apararPendentes(conta.id);
  };
}

export async function enviarLinkDeConfirmacao(
  ...dados: Parameters<typeof prepararLinkDeConfirmacao>
): Promise<void> {
  const enviar = await prepararLinkDeConfirmacao(...dados);
  await enviar();
}

/**
 * Sem cota de envio, o cadastro fica registrado mesmo assim: é o que faz o
 * reenvio saber que há mais de uma senha em jogo.
 */
export async function guardarSemEnviar(
  usuarioId: string,
  credencial: Credencial,
): Promise<void> {
  await guardarPendente(usuarioId, credencial, false);
}

/** Os cadastros pendentes (o mais novo primeiro) e o que criou a conta. */
async function credenciaisDe(
  usuarioId: string,
  executor: typeof db | Transacao = db,
): Promise<Credencial[]> {
  const pendentes = await executor
    .select({
      nome: confirmacaoEmail.nome,
      hashDaSenha: confirmacaoEmail.hashSenha,
      cadastroHash: confirmacaoEmail.cadastroHash,
    })
    .from(confirmacaoEmail)
    .where(
      and(
        eq(confirmacaoEmail.usuarioId, usuarioId),
        isNotNull(confirmacaoEmail.hashSenha),
      ),
    )
    .orderBy(desc(confirmacaoEmail.criadoEm));
  const daConta = await executor
    .select({
      nome: user.name,
      hashDaSenha: account.password,
      cadastroHash: sql<string | null>`null`,
    })
    .from(account)
    .innerJoin(user, eq(user.id, account.userId))
    .where(
      and(eq(account.userId, usuarioId), eq(account.providerId, "credential")),
    );
  return [...pendentes, ...daConta].filter(
    (c): c is Credencial => c.nome !== null && c.hashDaSenha !== null,
  );
}

/**
 * A senha que um reenvio pode ativar. Só existe se houve um único cadastro:
 * com dois, não há como saber qual é o do dono do e-mail, e escolher ativaria
 * a senha de um terceiro. Os vencidos também contam.
 */
export async function credencialDoReenvio(
  usuarioId: string,
): Promise<Credencial | null> {
  const todas = await credenciaisDe(usuarioId);
  const distintas = new Set(todas.map((c) => c.hashDaSenha));
  return distintas.size === 1 ? todas[0] : null;
}

/**
 * Só para scripts/link-de-confirmacao.ts, em desenvolvimento: o link do
 * cadastro pendente mais novo, sem enviar nada.
 */
export async function linkParaConfirmar(email: string): Promise<string | null> {
  const [conta] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  if (!conta) return null;
  const [credencial] = await credenciaisDe(conta.id);
  if (!credencial) return null;
  return (await guardarPendente(conta.id, credencial, true))?.url ?? null;
}

export async function enviarAvisoDeTentativa(email: string): Promise<void> {
  await enviador.enviar(
    emailDeTentativaDeCadastro(email, {
      entrar: endereco("/entrar"),
      recuperar: endereco("/esqueci-a-senha"),
    }),
  );
}

export type Confirmada =
  | { variasSenhas: true; email: string }
  | {
      variasSenhas: false;
      usuarioId: string;
      email: string;
      superAdmin: boolean;
      /** O link tinha menos de uma hora. */
      recente: boolean;
      /** A marca do navegador que fez o cadastro. */
      cadastroHash: string | null;
    };

/**
 * Gasta o link e confirma a conta com o nome e a senha daquele cadastro. Os
 * outros links morrem. De várias chamadas simultâneas, só uma recebe a conta.
 * Se houve mais de um cadastro, não gasta nem confirma nada: apagar a linha
 * faria o reenvio voltar a ver uma senha só.
 */
export async function confirmarPorLink(
  token: string,
): Promise<Confirmada | null> {
  const vale = and(
    eq(confirmacaoEmail.tokenHash, resumoDoToken(token)),
    gt(confirmacaoEmail.expiraEm, sql`now()`),
  );
  return db.transaction(async (tx) => {
    const [link] = await tx
      .select({
        usuarioId: user.id,
        email: user.email,
        superAdmin: user.superAdmin,
      })
      .from(confirmacaoEmail)
      .innerJoin(user, eq(user.id, confirmacaoEmail.usuarioId))
      .where(vale);
    if (!link || !(await travarPendente(tx, link.usuarioId))) return null;

    // Conferido de novo sob a trava: o link pode ter sido gasto na fila.
    if ((await tx.$count(confirmacaoEmail, vale)) === 0) return null;
    const senhas = await credenciaisDe(link.usuarioId, tx);
    if (new Set(senhas.map((c) => c.hashDaSenha)).size > 1) {
      return { variasSenhas: true as const, email: link.email };
    }

    // A idade do link é medida pelo relógio do banco.
    const [gasto] = await tx
      .delete(confirmacaoEmail)
      .where(vale)
      .returning({
        nome: confirmacaoEmail.nome,
        hashDaSenha: confirmacaoEmail.hashSenha,
        cadastroHash: confirmacaoEmail.cadastroHash,
        recente: sql<boolean>`${confirmacaoEmail.criadoEm} > now() - make_interval(secs => ${ENTRA_DIRETO_ATE_S}::int)`,
      });
    if (!gasto) return null;

    const { usuarioId } = link;
    const { nome, hashDaSenha, recente, cadastroHash } = gasto;
    // Link antigo, sem cadastro junto: vale a senha que a conta já tem.
    const dados = nome !== null && hashDaSenha !== null;
    await tx
      .update(user)
      .set({
        ...(dados ? { name: nome } : {}),
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(user.id, usuarioId));
    if (dados) {
      await tx
        .update(account)
        .set({ password: hashDaSenha, updatedAt: new Date() })
        .where(
          and(
            eq(account.userId, usuarioId),
            eq(account.providerId, "credential"),
          ),
        );
    }
    await tx
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.usuarioId, usuarioId));
    await tx.delete(session).where(eq(session.userId, usuarioId));
    await apagarAparelhos(usuarioId, tx);
    return {
      ...link,
      variasSenhas: false as const,
      superAdmin: Boolean(link.superAdmin),
      recente,
      cadastroHash,
    };
  });
}
