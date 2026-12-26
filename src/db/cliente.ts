import "server-only";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/env";
import { limparErrosDeConsulta } from "./erros";
import * as schema from "./schema";

/** Só o código ou o tipo: a mensagem pode trazer dado da conexão. */
function anotarQueda(erro: Error & { code?: string }) {
  console.error(`[banco] conexão perdida (${erro.code ?? erro.name})`);
}

// Em desenvolvimento o Next recarrega módulos; guardar o pool no escopo
// global evita abrir conexões novas a cada recarga.
const global_ = globalThis as unknown as { __pool?: Pool };
const pool =
  global_.__pool ??
  new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    // Nos testes, conexão aberta fica aberta: no Node 24, até o 24.15, cada
    // nova é uma chance de o processo cair no Windows (corrigido no 24.16.0,
    // ver README). Fora deles, o padrão da biblioteca.
    ...(env.NODE_ENV === "test"
      ? { idleTimeoutMillis: 0, allowExitOnIdle: true }
      : {}),
  });
if (env.NODE_ENV !== "production") global_.__pool = pool;

// Sem estes ouvintes, uma conexão que cai derruba o processo e o erro impresso
// traz os dados da conexão. O pool só ouve a conexão ociosa; a que está em uso
// precisa do ouvinte dela.
if (pool.listenerCount("error") === 0) {
  pool.on("error", anotarQueda);
  pool.on("connect", (conexao) => conexao.on("error", anotarQueda));
}

export const db = drizzle(pool, { schema });

// Antes de qualquer consulta: nenhum erro de banco leva parâmetros.
limparErrosDeConsulta(
  (
    db as unknown as {
      session: { prepareQuery: (...args: unknown[]) => object };
    }
  ).session.prepareQuery({ sql: "", params: [] }, undefined, undefined, false),
);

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
  // Para quem já está numa transação: o contexto entra nela (e continua
  // valendo nela até o fim, mesmo depois de `operacao` voltar).
  executor: typeof db | Transacao = db,
): Promise<T> {
  return executor.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.usuario_id', ${contexto.usuarioId}, true),
                 set_config('app.organizacao_id', ${contexto.organizacaoId ?? ""}, true)`,
    );
    return operacao(tx);
  });
}

/**
 * Roda uma junção com `equipamento` sem laço aninhado. Empresa que ainda não
 * está na estatística do banco (nova, ou com muita carga de uma vez) é estimada
 * em uma linha, e a junção vira um laço de milhões de voltas: 5 mil
 * equipamentos levavam o painel a passar de 4 s. Muda só o caminho que o banco
 * toma, não o que ele devolve. Só em volta de quem precisa: há consultas em que
 * o laço é o melhor caminho.
 *
 * O `jit` é desligado junto: com o corte em um prédio só, o laço é o único
 * jeito de juntar, o banco o usa mesmo proibido, com um custo fictício enorme,
 * e esse custo liga a compilação, que leva cem vezes mais que a consulta.
 *
 * `set local` vale só nesta transação, e `to default` devolve o que a conexão
 * já tinha.
 */
export async function semLacoAninhado<T>(
  tx: Transacao,
  consulta: () => PromiseLike<T>,
): Promise<T> {
  await tx.execute(sql`set local enable_nestloop = off; set local jit = off`);
  const resultado = await consulta();
  await tx.execute(
    sql`set local enable_nestloop to default; set local jit to default`,
  );
  return resultado;
}
