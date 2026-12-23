// globalSetup dos testes de banco: cria um banco só para esta execução, aplica
// as permissões e as migrações e apaga tudo no fim. Assim várias pessoas (e o
// servidor de desenvolvimento) usam o mesmo Postgres sem uma rodada travar ou
// apagar linhas da outra.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { urlDoDono } from "./endereco";

const PADRAO = /^brigada_teste_(\d+)_[0-9a-f]{6}$/;
const SOBRA_DEPOIS_DE_MS = 60 * 60 * 1000;

async function com<T>(banco: string, faz: (c: Client) => Promise<T>) {
  const cliente = new Client({ connectionString: urlDoDono(banco) });
  await cliente.connect();
  try {
    return await faz(cliente);
  } finally {
    await cliente.end();
  }
}

/** Bancos de execuções que foram mortas antes de se limpar. */
async function apagarSobras(c: Client): Promise<void> {
  const { rows } = await c.query("select datname from pg_database");
  for (const { datname } of rows) {
    const criado = PADRAO.exec(datname)?.[1];
    if (!criado || Date.now() - Number(criado) < SOBRA_DEPOIS_DE_MS) continue;
    // Sem FORCE: se alguém ainda usa, o erro é ignorado e ele fica.
    await c.query(`drop database if exists ${datname}`).catch(() => {});
  }
}

export default async function prepararBanco() {
  // Já veio de fora (depuração): usa e não apaga.
  if (process.env.BANCO_DE_TESTE) return;

  const banco = `brigada_teste_${Date.now()}_${randomBytes(3).toString("hex")}`;
  await com("postgres", async (c) => {
    await apagarSobras(c);
    // template0: ninguém se conecta nele, então criar em paralelo não falha.
    await c.query(`create database ${banco} template template0`);
  });
  const apagar = () =>
    com("postgres", async (c) => {
      // Cada conexão é uma chance de o Node cair no Windows (ver README).
      // O número fica à vista para ninguém multiplicá-lo sem perceber.
      const { rows } = await c.query(
        "select sessions from pg_stat_database where datname = $1",
        [banco],
      );
      console.log(`[testes] conexões abertas no banco: ${rows[0]?.sessions}`);
      await c.query(`drop database if exists ${banco} with (force)`);
    });

  try {
    await com(banco, async (c) => {
      // As mesmas permissões do banco de desenvolvimento, do mesmo arquivo.
      // O usuário já existe (é do servidor, não do banco).
      const permissoes = readFileSync("docker/init.sql", "utf8")
        .replace(/CREATE ROLE[^;]*;/, "")
        .replace("ON DATABASE brigada ", `ON DATABASE ${banco} `);
      await c.query(permissoes);
      await migrate(drizzle(c), { migrationsFolder: "src/db/migracoes" });
    });
  } catch (erro) {
    await apagar();
    throw erro;
  }

  process.env.BANCO_DE_TESTE = banco;
  return apagar;
}
