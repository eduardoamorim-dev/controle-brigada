import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { env } from "@/env";

// Os links enviados por e-mail: confirmação e nova senha.

export function novoToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Só o resumo vai para o banco. */
export function resumoDoToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// O endereço vem da configuração, nunca do cabeçalho Host do pedido. O token
// vai no fragmento (#), que o navegador não manda ao servidor: não fica em log
// de acesso nem vaza no Referer.
export function endereco(caminho: string, token?: string): string {
  const url = new URL(caminho, env.BETTER_AUTH_URL).toString();
  return token ? `${url}#${token}` : url;
}
