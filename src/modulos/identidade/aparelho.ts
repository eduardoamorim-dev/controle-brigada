import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, type Transacao } from "@/db/cliente";
import { DURACAO_DO_APARELHO_S } from "./cookie-do-aparelho";
import { aparelho, user } from "./schema";

// "Aparelho conhecido": depois de uma entrada certa, o navegador guarda um
// token daquela conta. Com ele, as tentativas daquela conta naquele aparelho
// têm contador próprio, e um colega que erre o CPF dela em outro lugar não a
// deixa de fora.
//
// O token não dá acesso a nada: a senha continua sendo exigida. Ele só decide
// qual contador de tentativas vale.
//
// O cookie guarda um token por conta, para um tablet compartilhado servir a
// várias pessoas. Um token nunca é reaproveitado entre contas.

export const APARELHOS_POR_CONTA = 10;
const CONTAS_POR_APARELHO = 50;

/** Os tokens do cookie. O que não tiver o formato de um token é ignorado. */
export function lerTokens(valor: string | undefined): string[] {
  const tokens = (valor ?? "")
    .split(".")
    .filter((t) => /^[A-Za-z0-9_-]{43}$/.test(t));
  return [...new Set(tokens)].slice(0, CONTAS_POR_APARELHO);
}

function resumo(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Lista vazia no SQL daria caminho diferente; "" não é resumo de nada.
function resumos(tokens: string[]): string[] {
  return tokens.length > 0 ? tokens.map(resumo) : [""];
}

const aindaVale = sql`${aparelho.ultimoUso} > now() - make_interval(secs => ${DURACAO_DO_APARELHO_S}::int)`;

/**
 * O id do aparelho, se o cookie traz um token válido para a conta que se
 * identifica com `login`. A consulta é feita sempre, com ou sem cookie e
 * exista a conta ou não, para o tempo de resposta não contar nada.
 */
export async function aparelhoConhecido(
  tokens: string[],
  login: string,
  porEmail: boolean,
): Promise<string | null> {
  const [linha] = await db
    .select({ id: aparelho.id })
    .from(aparelho)
    .innerJoin(user, eq(user.id, aparelho.usuarioId))
    .where(
      and(
        inArray(aparelho.tokenHash, resumos(tokens)),
        eq(porEmail ? user.email : user.username, login),
        aindaVale,
      ),
    )
    .limit(1);
  return linha?.id ?? null;
}

/**
 * Chamada só depois de uma entrada com a senha certa. Devolve o novo valor do
 * cookie, ou null se não é para lembrar (senha ainda provisória: quem a criou
 * também a conhece).
 */
export async function lembrarAparelho(
  usuarioId: string,
  tokens: string[],
): Promise<string | null> {
  return db.transaction(async (tx) => {
    // Entradas simultâneas da mesma conta fazem fila, para o teto valer.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`aparelho:${usuarioId}`}, 0))`,
    );
    const [conta] = await tx
      .select({ provisoria: user.trocarSenha })
      .from(user)
      .where(eq(user.id, usuarioId));
    if (!conta || conta.provisoria) return null;

    const existentes = await tx
      .select({ dono: aparelho.usuarioId, hash: aparelho.tokenHash })
      .from(aparelho)
      .where(and(inArray(aparelho.tokenHash, resumos(tokens)), aindaVale));
    const donoDe = new Map(existentes.map((e) => [e.hash, e.dono]));

    let atual = tokens.find((t) => donoDe.get(resumo(t)) === usuarioId);
    if (atual) {
      await tx
        .update(aparelho)
        .set({ ultimoUso: sql`clock_timestamp()` })
        .where(eq(aparelho.tokenHash, resumo(atual)));
    } else {
      atual = randomBytes(32).toString("base64url");
      await tx.insert(aparelho).values({
        usuarioId,
        tokenHash: resumo(atual),
        ultimoUso: sql`clock_timestamp()`,
      });
      // Passou do teto: saem os usados há mais tempo.
      await tx.execute(sql`
        DELETE FROM aparelho WHERE usuario_id = ${usuarioId} AND id NOT IN (
          SELECT id FROM aparelho WHERE usuario_id = ${usuarioId}
          ORDER BY ultimo_uso DESC LIMIT ${APARELHOS_POR_CONTA}::int
        )
      `);
    }

    // Os tokens das outras contas ficam; os que já não existem saem.
    const outros = tokens.filter((t) => t !== atual && donoDe.has(resumo(t)));
    return [atual, ...outros].slice(0, CONTAS_POR_APARELHO).join(".");
  });
}

/**
 * O uso da sessão mantém o aparelho vivo, sem precisar entrar de novo. Grava no
 * máximo uma vez por dia, só em aparelho da própria pessoa que ainda vale: um
 * vencido não volta à vida.
 */
export async function renovarUsoDoAparelho(
  usuarioId: string,
  tokens: string[],
): Promise<void> {
  if (tokens.length === 0) return;
  await db
    .update(aparelho)
    .set({ ultimoUso: sql`now()` })
    .where(
      and(
        eq(aparelho.usuarioId, usuarioId),
        inArray(aparelho.tokenHash, resumos(tokens)),
        aindaVale,
        sql`${aparelho.ultimoUso} < now() - interval '1 day'`,
      ),
    );
}

/**
 * Esquece todos os aparelhos da conta. Usar sempre que a senha mudar por
 * qualquer caminho (troca, redefinição pelo chefe) e na desativação. Aceita a
 * transação de quem chama.
 */
export async function apagarAparelhos(
  usuarioId: string,
  tx: Transacao | typeof db = db,
): Promise<void> {
  await tx.delete(aparelho).where(eq(aparelho.usuarioId, usuarioId));
}
