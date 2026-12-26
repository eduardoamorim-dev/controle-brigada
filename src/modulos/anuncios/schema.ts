// Anunciantes: cadastro da PLATAFORMA, sem empresa (não há `organizacao_id`).
// Quem protege é o privilégio: a migração 0042 tira todo direito da aplicação,
// e só os comandos de scripts/, pela conexão do dono, gravam aqui.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { CATEGORIAS, UFS } from "./regras";

const lista = (valores: readonly string[]) =>
  sql.raw(valores.map((v) => `'${v}'`).join(", "));

export const anunciante = pgTable(
  "anunciante",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nome: text("nome").notNull(),
    razaoSocial: text("razao_social").notNull(),
    // Não se edita: trocá-lo faria de um anunciante outro, com o aceite do primeiro.
    cnpj: text("cnpj").notNull(),
    site: text("site"),
    // O contato pode ser apagado, a pedido da pessoa.
    contatoNome: text("contato_nome"),
    telefone: text("telefone"),
    emailDePedidos: text("email_de_pedidos"),
    // Do e-mail de pedidos: trocou o endereço, pede o aceite de novo.
    aceiteEm: date("aceite_em", { mode: "string" }),
    ativo: boolean("ativo").notNull().default(true),
    versao: integer("versao").notNull().default(1),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("anunciante_cnpj_uq").on(t.cnpj),
    check("anunciante_cnpj_ck", sql`${t.cnpj} ~ '^[0-9A-Z]{12}[0-9]{2}$'`),
    check(
      "anunciante_tamanhos_ck",
      sql`char_length(${t.nome}) BETWEEN 2 AND 80 AND char_length(${t.razaoSocial}) BETWEEN 2 AND 160 AND char_length(${t.contatoNome}) BETWEEN 2 AND 80 AND char_length(${t.emailDePedidos}) BETWEEN 6 AND 254`,
    ),
    check(
      "anunciante_site_ck",
      sql`${t.site} LIKE 'https://%' AND char_length(${t.site}) <= 200`,
    ),
    check("anunciante_telefone_ck", sql`${t.telefone} ~ '^[0-9]{10,13}$'`),
    // Ativo recebe pedidos: tem para onde mandar e o aceite daquele endereço.
    check(
      "anunciante_ativo_ck",
      sql`NOT ${t.ativo} OR (${t.emailDePedidos} IS NOT NULL AND ${t.aceiteEm} IS NOT NULL)`,
    ),
  ],
);

export const anuncianteCategoria = pgTable(
  "anunciante_categoria",
  {
    anuncianteId: uuid("anunciante_id")
      .notNull()
      .references(() => anunciante.id, { onDelete: "cascade" }),
    categoria: text("categoria").notNull(),
  },
  (t) => [
    primaryKey({
      name: "anunciante_categoria_pk",
      columns: [t.anuncianteId, t.categoria],
    }),
    check(
      "anunciante_categoria_ck",
      sql`${t.categoria} IN (${lista(CATEGORIAS.map(([c]) => c))})`,
    ),
  ],
);

export const anuncianteArea = pgTable(
  "anunciante_area",
  {
    anuncianteId: uuid("anunciante_id")
      .notNull()
      .references(() => anunciante.id, { onDelete: "cascade" }),
    // Sigla da UF ou código de 7 dígitos do município no IBGE.
    codigo: text("codigo").notNull(),
  },
  (t) => [
    primaryKey({
      name: "anunciante_area_pk",
      columns: [t.anuncianteId, t.codigo],
    }),
    check(
      "anunciante_area_ck",
      sql`${t.codigo} IN (${lista(Object.keys(UFS))}) OR (${t.codigo} ~ '^[0-9]{7}$' AND left(${t.codigo}, 2) IN (${lista(Object.values(UFS))}))`,
    ),
  ],
);
