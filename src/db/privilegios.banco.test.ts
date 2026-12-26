import "@/db/teste/ambiente";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { urlDoDono } from "@/db/teste/endereco";

// Tabela SEM `organizacao_id` não entra no isolamento por empresa: o que a
// protege é o privilégio. E tabela nova nasce gravável pela aplicação
// (privilégio padrão, docker/init.sql). Por isso a lista é fechada, nos dois
// sentidos: tudo o que guarda ou mostra linha em `public` sem a coluna está
// aqui, com o que a aplicação pode nela. Entra aqui também a tabela de empresa
// em que esquecerem a coluna.

const DIREITOS = [
  "SELECT",
  "INSERT",
  "UPDATE",
  "DELETE",
  "TRUNCATE",
  "REFERENCES",
  "TRIGGER",
] as const;
/** Os que o Postgres também concede coluna por coluna. */
const DE_COLUNA = ["SELECT", "INSERT", "UPDATE", "REFERENCES"];

const TUDO_QUE_A_APLICACAO_FAZ = "SELECT INSERT UPDATE DELETE";

/** "tabela": o que `brigada_app` pode; depois de "+", só em algumas colunas. */
const SEM_EMPRESA: Record<string, string> = {
  account: TUDO_QUE_A_APLICACAO_FAZ,
  aparelho: TUDO_QUE_A_APLICACAO_FAZ,
  confirmacao_email: TUDO_QUE_A_APLICACAO_FAZ,
  redefinicao_senha: TUDO_QUE_A_APLICACAO_FAZ,
  session: TUDO_QUE_A_APLICACAO_FAZ,
  tentativa_entrada: TUDO_QUE_A_APLICACAO_FAZ,
  user: TUDO_QUE_A_APLICACAO_FAZ,
  verification: TUDO_QUE_A_APLICACAO_FAZ,
  organizacao: "SELECT INSERT +UPDATE(nome)",
  anunciante: "",
  anunciante_area: "",
  anunciante_categoria: "",
};

let dono: Client;
beforeAll(async () => {
  dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
});
afterAll(async () => {
  await dono.end();
});

describe("tabelas sem empresa", () => {
  it("são exatamente as da lista, cada uma com o que a aplicação pode", async () => {
    const { rows: tabelas } = await dono.query<{ nome: string }>(
      `select c.relname as nome from pg_class c
        where c.relnamespace = 'public'::regnamespace
          and c.relkind in ('r', 'p', 'v', 'm', 'f')
          and not exists (select 1 from pg_attribute a
            where a.attrelid = c.oid and a.attname = 'organizacao_id'
              and not a.attisdropped)
        order by 1`,
    );
    const achado: Record<string, string> = {};
    for (const { nome } of tabelas) {
      const tabela = `public."${nome}"`;
      const podem: string[] = [];
      for (const direito of DIREITOS) {
        // Conta também o que vier de PUBLIC ou por herança.
        const {
          rows: [r],
        } = await dono.query<{ toda: boolean }>(
          "select has_table_privilege('brigada_app', $1, $2) as toda",
          [tabela, direito],
        );
        if (r.toda) {
          podem.push(direito);
          continue;
        }
        if (!DE_COLUNA.includes(direito)) continue;
        const { rows: colunas } = await dono.query<{ c: string }>(
          `select a.attname as c from pg_attribute a
            where a.attrelid = $1::regclass and a.attnum > 0
              and not a.attisdropped
              and has_column_privilege('brigada_app', a.attrelid, a.attnum, $2)
            order by 1`,
          [tabela, direito],
        );
        if (colunas.length) {
          podem.push(`+${direito}(${colunas.map((x) => x.c).join(",")})`);
        }
      }
      achado[nome] = podem.join(" ");
    }
    expect(achado).toEqual(SEM_EMPRESA);
  });
});
