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

/**
 * Põe (ou tira) a marca de conta da plataforma. Só o dono do banco consegue:
 * o papel da aplicação é recusado (migração 0033).
 */
export async function marcarPlataforma(
  alvo: { id: string } | { email: string },
  valor = true,
) {
  await comoDono(async (c) => {
    const { rowCount } = await ("id" in alvo
      ? c.query(`update "user" set super_admin = $2 where id = $1`, [
          alvo.id,
          valor,
        ])
      : c.query(`update "user" set super_admin = $2 where email = $1`, [
          alvo.email,
          valor,
        ]));
    if (rowCount !== 1) throw new Error("conta não encontrada");
  });
}

/**
 * Marca como conta da plataforma uma conta que JÁ tem vínculo: o estado que
 * existia antes da migração 0033 e que o banco hoje recusa. Só o dono do
 * banco consegue, desligando a conferência das chaves nesta transação dele.
 * Serve para provar que o código segura esse resto sozinho.
 */
export async function marcarPlataformaComoAntes(usuarioId: string) {
  await comoDono(async (c) => {
    await c.query("begin");
    try {
      await c.query("set local session_replication_role = replica");
      await c.query(`update "user" set super_admin = true where id = $1`, [
        usuarioId,
      ]);
      await c.query("commit");
    } catch (erro) {
      await c.query("rollback");
      throw erro;
    }
  });
}

/**
 * Tenta marcar a conta COMO A APLICAÇÃO, sem contexto nenhum, com o gatilho
 * da marca desligado: sobra só a chave de `membro` para recusar. É a prova de
 * que a chave não depende do isolamento por empresa (sem contexto, a
 * aplicação não enxerga vínculo nenhum). Tudo numa transação do dono, que é
 * desfeita: o gatilho nunca fica desligado para mais ninguém.
 * Devolve "codigo:restrição" do erro, ou "passou".
 */
export async function marcarSoComAChave(usuarioId: string): Promise<string> {
  let saida = "passou";
  await comoDono(async (c) => {
    await c.query("begin");
    try {
      await c.query(
        `alter table "user" disable trigger user_marca_so_pelo_dono`,
      );
      await c.query("set local role brigada_app");
      await c.query(`update "user" set super_admin = true where id = $1`, [
        usuarioId,
      ]);
    } catch (erro) {
      const e = erro as { code?: string; constraint?: string };
      saida = `${e.code}:${e.constraint}`;
    } finally {
      await c.query("rollback");
    }
  });
  return saida;
}

/** Uma leitura com o dono do banco, que enxerga todas as empresas. */
export async function lerComoDono<T>(sql: string, valores: unknown[] = []) {
  let linhas: T[] = [];
  await comoDono(async (c) => {
    linhas = (await c.query(sql, valores)).rows as T[];
  });
  return linhas;
}

/**
 * Uma linha de auditoria com a DATA escolhida, para testar período. Só o dono
 * do banco consegue: para a aplicação, o banco põe sempre a hora da gravação
 * (gatilho da migração 0036).
 */
export async function auditoriaComData(linha: {
  organizacaoId: string;
  acao: string;
  /** Um intervalo do Postgres somado a agora: "-2 years", "36 hours". */
  deslocamento?: string;
  /** Ou a data inteira. */
  quando?: string;
  atorUsuarioId?: string;
  alvoTipo?: string;
  alvoId?: string;
  dados?: object;
}): Promise<void> {
  await comoDono(async (c) => {
    await c.query(
      `insert into auditoria
         (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, dados, criado_em)
       values ($1, $2, $3, $4, $5, $6::jsonb,
               coalesce($7::timestamptz, now() + coalesce($8, '0')::interval))`,
      [
        linha.organizacaoId,
        linha.atorUsuarioId ?? null,
        linha.acao,
        linha.alvoTipo ?? null,
        linha.alvoId ?? null,
        linha.dados ? JSON.stringify(linha.dados) : null,
        linha.quando ?? null,
        linha.deslocamento ?? null,
      ],
    );
  });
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
