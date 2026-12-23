import { APIError } from "better-auth/api";

/**
 * Códigos do Better Auth que viram a resposta "e-mail, CPF ou senha errados".
 * E-mail não confirmado entra aqui: a biblioteca só o devolve com a senha
 * certa, mas quem se cadastra com o e-mail de outra pessoa conhece a senha que
 * escolheu. Uma resposta própria diria a ele se o e-mail era novo.
 */
export const SENHA_ERRADA: ReadonlySet<string> = new Set([
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_USERNAME_OR_PASSWORD",
  "EMAIL_NOT_VERIFIED",
]);

/**
 * O código de uma recusa da biblioteca, ou null se o erro não é dela. O
 * status não basta: "não consegui criar a sessão" também sai como 401.
 */
export function codigoDaRecusa(erro: unknown): string | null {
  if (!(erro instanceof APIError)) return null;
  return erro.body?.code ?? String(erro.status);
}
