import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/env";

/**
 * Resumo de um pedido, com chave tirada do segredo do servidor: serve para
 * saber se o reenvio é do mesmo pedido sem deixar o conteúdo adivinhável. As
 * tabelas não se apagam, e um resumo sem chave deixaria quem tem uma cópia do
 * banco testar CPFs até acertar o que foi digitado. Cada uso tem o seu rótulo.
 */
export function resumoDe(rotulo: string, conteudo: unknown) {
  const chave = createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(rotulo)
    .digest();
  return createHmac("sha256", chave)
    .update(JSON.stringify(conteudo))
    .digest("hex");
}
