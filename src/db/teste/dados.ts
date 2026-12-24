// Criação e limpeza de dados de teste. Os arquivos de uma rodada dividem o
// mesmo banco temporário, então cada teste usa identificadores aleatórios e
// apaga só o que criou.
import { randomInt, randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { urlDoDono } from "./endereco";

/** Um CPF com dígitos verificadores certos, diferente a cada chamada. */
export function cpfAleatorio(): string {
  const digitos = Array.from({ length: 9 }, () => randomInt(10));
  for (let n = 0; n < 2; n++) {
    const soma = digitos.reduce(
      (s, d, i) => s + d * (digitos.length + 1 - i),
      0,
    );
    digitos.push(((soma * 10) % 11) % 10);
  }
  return digitos.join("");
}

export function ipAleatorio(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
}

export function emailAleatorio(): string {
  return `teste-${randomUUID()}@exemplo.test`;
}

// A limpeza usa o dono do banco: a aplicação não pode apagar auditoria. Uma
// conexão só por worker, reaproveitada: ver README sobre a queda no Windows.
let dono: Pool | undefined;

async function comoDono(operacao: (c: PoolClient) => Promise<void>) {
  dono ??= new Pool({
    connectionString: urlDoDono(),
    max: 1,
    idleTimeoutMillis: 0,
    allowExitOnIdle: true,
  });
  // Conexão que cai sem ouvinte vira exceção com os dados dela.
  if (dono.listenerCount("connect") === 0) {
    dono.on("error", () => {});
    dono.on("connect", (conexao) => conexao.on("error", () => {}));
  }
  const cliente = await dono.connect();
  try {
    await operacao(cliente);
  } finally {
    cliente.release();
  }
}

/** Os dados das linhas sem empresa: a aplicação grava e não consegue ler. */
export async function registroDaPlataforma(alvoId: string): Promise<unknown[]> {
  let dados: unknown[] = [];
  await comoDono(async (c) => {
    const { rows } = await c.query(
      "select dados from auditoria where organizacao_id is null and alvo_id = $1",
      [alvoId],
    );
    dados = rows.map((r) => r.dados);
  });
  return dados;
}

/** Apaga as contas de teste e as empresas em que elas estão. */
export async function apagarUsuarios(ids: string[]): Promise<void> {
  await comoDono(async (c) => {
    const { rows } = await c.query(
      "select organizacao_id from membro where usuario_id = any($1)",
      [ids],
    );
    const empresas = rows.map((r) => r.organizacao_id);
    await apagarEmpresasCom(c, empresas);
    await c.query('delete from "user" where id = any($1)', [ids]);
  });
}

export async function apagarEmpresas(ids: string[]): Promise<void> {
  await comoDono((c) => apagarEmpresasCom(c, ids));
}

async function apagarEmpresasCom(c: PoolClient, ids: string[]) {
  // A atribuição sai antes: cargo em uso não pode ser apagado (RESTRICT).
  for (const tabela of ["auditoria", "atribuicao_cargo", "convite"]) {
    await c.query(`delete from ${tabela} where organizacao_id = any($1)`, [
      ids,
    ]);
  }
  await c.query("delete from organizacao where id = any($1)", [ids]);
}
