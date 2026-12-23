import "server-only";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/env";
import * as schema from "./schema";

// Em desenvolvimento o Next recarrega módulos; guardar o pool no escopo
// global evita abrir conexões novas a cada recarga.
const global_ = globalThis as unknown as { __pool?: Pool };
const pool =
  global_.__pool ?? new Pool({ connectionString: env.DATABASE_URL, max: 10 });
if (env.NODE_ENV !== "production") global_.__pool = pool;

export const db = drizzle(pool, { schema });

export type Transacao = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ContextoBanco = {
  usuarioId: string;
  organizacaoId?: string;
};

/**
 * Abre uma transação informando ao banco quem está agindo e em qual empresa.
 * As regras de isolamento (RLS) usam esses dois valores: sem eles, as tabelas
 * de empresa não devolvem nenhuma linha. Todo acesso a dado de empresa passa
 * por aqui.
 */
export function comContexto<T>(
  contexto: ContextoBanco,
  operacao: (tx: Transacao) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.usuario_id', ${contexto.usuarioId}, true),
                 set_config('app.organizacao_id', ${contexto.organizacaoId ?? ""}, true)`,
    );
    return operacao(tx);
  });
}
