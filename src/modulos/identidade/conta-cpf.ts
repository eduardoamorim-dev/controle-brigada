import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/cliente";
import { account, user } from "./schema";

// Conta só com CPF: quem não tem e-mail, cadastrado pelo chefe. O e-mail dela é
// interno, não leva o CPF e nunca é confirmado, para que nenhum envio e nenhuma
// recuperação por e-mail a alcancem. A entrada é nossa (ver entrar, em
// acoes.ts), porque a da biblioteca exige e-mail confirmado.

const DOMINIO_INTERNO = "@interno.invalid";

export const VALIDADE_DA_SENHA_PROVISORIA_S = 60 * 60 * 24 * 7;

export function emailInterno(): string {
  return `${randomUUID()}${DOMINIO_INTERNO}`;
}

export function ehEmailInterno(email: string): boolean {
  return email.trim().toLowerCase().endsWith(DOMINIO_INTERNO);
}

// Sem 0/o e 1/l/i, para ditar sem confusão.
const LETRAS = "abcdefghjkmnpqrstuvwxyz23456789";

/** xxxx-xxxx-xxxx, sorteada pelo sistema: ninguém cria "brigada123". */
export function gerarSenhaProvisoria(): string {
  const grupo = () =>
    Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join("");
  return `${grupo()}-${grupo()}-${grupo()}`;
}

export function prazoDaSenhaProvisoria(): Date {
  return new Date(Date.now() + VALIDADE_DA_SENHA_PROVISORIA_S * 1000);
}

/** A conta de CPF deste número, com o hash em vigor. Null se não há. */
export async function contaDeCpf(cpf: string) {
  const [conta] = await db
    .select({
      id: user.id,
      hash: account.password,
      trocarSenha: user.trocarSenha,
      provisoriaAte: user.senhaProvisoriaAte,
    })
    .from(user)
    .innerJoin(
      account,
      and(eq(account.userId, user.id), eq(account.providerId, "credential")),
    )
    .where(and(eq(user.username, cpf), eq(user.tipoConta, "cpf")));
  if (!conta?.hash) return null;
  const vencida = Boolean(
    conta.trocarSenha &&
      conta.provisoriaAte &&
      conta.provisoriaAte.getTime() <= Date.now(),
  );
  return { id: conta.id, hash: conta.hash, vencida };
}
