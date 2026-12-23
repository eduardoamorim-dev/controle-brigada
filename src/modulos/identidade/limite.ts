import "server-only";
import { createHash } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/cliente";
import { tentativaEntrada } from "./schema";

// Espera crescente contra adivinhação de senha.
//
// A conta nunca é travada de vez: como o CPF dos colegas é conhecido,
// um bloqueio definitivo deixaria qualquer um impedir outro de entrar.
// Em vez disso, cada falha depois do limite dobra a espera, até um teto.

const ESPERA_INICIAL_S = 30;
const ESPERA_MAXIMA_S = 15 * 60;
const ESQUECER_APOS_S = 60 * 60;

/** Falhas toleradas antes de começar a espera. */
export const LIMITE = {
  // Uma pessoa errando a própria senha.
  conta: 5,
  // Vários funcionários podem sair pelo mesmo IP da empresa.
  ip: 20,
  // Cadastros a partir de um mesmo IP, por hora.
  cadastro: 5,
} as const;

function resumo(valor: string): string {
  return createHash("sha256").update(valor).digest("hex").slice(0, 40);
}

export function chaveDaConta(identificador: string): string {
  return `conta:${resumo(identificador.trim().toLowerCase())}`;
}

export function chaveDoIp(ip: string): string {
  return `ip:${resumo(ip)}`;
}

export function chaveDoCadastro(ip: string): string {
  return `cadastro:${resumo(ip)}`;
}

/** Segundos que ainda falta esperar, ou 0 se pode tentar. */
export async function segundosDeEspera(chaves: string[]): Promise<number> {
  const linhas = await db
    .select({ bloqueadoAte: tentativaEntrada.bloqueadoAte })
    .from(tentativaEntrada)
    .where(inArray(tentativaEntrada.chave, chaves));

  const agora = Date.now();
  let maior = 0;
  for (const { bloqueadoAte } of linhas) {
    if (!bloqueadoAte) continue;
    maior = Math.max(maior, Math.ceil((bloqueadoAte.getTime() - agora) / 1000));
  }
  return maior;
}

/** Conta uma falha e, passado o limite, define até quando esperar. */
export async function registrarFalha(
  chave: string,
  limite: number,
): Promise<void> {
  // A contagem é feita em uma instrução só, para duas tentativas
  // simultâneas não se perderem.
  const resultado = await db.execute<{ falhas: number }>(sql`
    INSERT INTO tentativa_entrada AS t (chave, falhas, ultima_falha)
    VALUES (${chave}, 1, now())
    ON CONFLICT (chave) DO UPDATE SET
      falhas = CASE
        WHEN t.ultima_falha < now() - make_interval(secs => ${ESQUECER_APOS_S}) THEN 1
        ELSE t.falhas + 1
      END,
      ultima_falha = now()
    RETURNING falhas
  `);

  const falhas = Number(resultado.rows[0]?.falhas ?? 1);
  if (falhas < limite) return;

  const dobras = Math.min(falhas - limite, 10);
  const espera = Math.min(ESPERA_INICIAL_S * 2 ** dobras, ESPERA_MAXIMA_S);
  await db
    .update(tentativaEntrada)
    .set({ bloqueadoAte: new Date(Date.now() + espera * 1000) })
    .where(eq(tentativaEntrada.chave, chave));
}

export async function limparFalhas(chave: string): Promise<void> {
  await db.delete(tentativaEntrada).where(eq(tentativaEntrada.chave, chave));
}

/** "2 minutos", "30 segundos" */
export function descreverEspera(segundos: number): string {
  if (segundos < 60) return `${segundos} segundos`;
  const minutos = Math.ceil(segundos / 60);
  return minutos === 1 ? "1 minuto" : `${minutos} minutos`;
}
