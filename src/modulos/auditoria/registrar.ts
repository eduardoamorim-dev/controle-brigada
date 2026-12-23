import "server-only";
import type { Transacao } from "@/db/cliente";
import { auditoria } from "./schema";

export type RegistroDeAuditoria = {
  organizacaoId: string | null;
  /** Null quando quem agiu é de fora da empresa que lê a linha. */
  atorUsuarioId: string | null;
  acao: string;
  alvoTipo?: string;
  alvoId?: string;
  /** Nunca coloque senha, CPF ou token aqui. */
  dados?: Record<string, unknown>;
  ip?: string;
};

/**
 * Grava uma linha de auditoria na mesma transação da ação: ou as duas
 * acontecem, ou nenhuma.
 */
export async function registrarAuditoria(
  tx: Transacao,
  r: RegistroDeAuditoria,
): Promise<void> {
  await tx.insert(auditoria).values(r);
}
