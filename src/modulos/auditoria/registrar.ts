import "server-only";
import { sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Acao, AcaoDaPlataforma } from "./catalogo";
import { auditoria } from "./schema";

export type RegistroDeAuditoria = {
  organizacaoId: string | null;
  /** Null quando quem agiu é de fora da empresa que lê a linha. */
  atorUsuarioId: string | null;
  /** Fora do catálogo não compila: a tela precisa saber dizer o que foi. */
  acao: Acao | AcaoDaPlataforma;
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

/**
 * Grava a linha só se quem agiu ainda não tem hoje (dia de Brasília) uma igual
 * para o mesmo alvo. É para o que se repete sem novidade, como abrir a mesma
 * ficha várias vezes: a primeira do dia fica, as outras não gravam nem falham.
 * Um comando só. Dois pedidos no mesmo instante podem gravar duas linhas: não
 * há índice único para isso, e uma linha a mais não esconde nada.
 */
export async function registrarUmaVezPorDia(
  tx: Transacao,
  r: Required<
    Pick<
      RegistroDeAuditoria,
      "organizacaoId" | "atorUsuarioId" | "acao" | "alvoTipo" | "alvoId"
    >
  > &
    Pick<RegistroDeAuditoria, "ip">,
): Promise<void> {
  await tx.execute(sql`
    insert into ${auditoria}
      (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, ip)
    select ${r.organizacaoId}::uuid, ${r.atorUsuarioId}, ${r.acao},
           ${r.alvoTipo}, ${r.alvoId}, ${r.ip ?? null}
     where not exists (
       select 1 from ${auditoria} ja
        where ja.organizacao_id = ${r.organizacaoId}::uuid
          and ja.alvo_id = ${r.alvoId}
          and ja.acao = ${r.acao}
          and ja.ator_usuario_id = ${r.atorUsuarioId}
          and ja.criado_em >= date_trunc(
                'day', now() at time zone 'America/Sao_Paulo'
              ) at time zone 'America/Sao_Paulo')`);
}
