import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "@/modulos/identidade/schema";

// Toda tabela daqui tem organizacao_id e fica atrás do isolamento por
// empresa (RLS), definido na migração 0001.

const criadoEm = timestamp("criado_em", { withTimezone: true })
  .notNull()
  .defaultNow();

export const organizacao = pgTable("organizacao", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  criadoEm,
});

export const unidade = pgTable(
  "unidade",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    criadoEm,
  },
  (t) => [index("unidade_org_idx").on(t.organizacaoId)],
);

export const edificacao = pgTable(
  "edificacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    unidadeId: uuid("unidade_id")
      .notNull()
      .references(() => unidade.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    criadoEm,
  },
  (t) => [index("edificacao_unidade_idx").on(t.unidadeId)],
);

// A pessoa dentro de uma empresa. A conta (user) é uma só; o membro é o
// vínculo dela com cada empresa.
export const membro = pgTable(
  "membro",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    matricula: text("matricula"),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm,
  },
  (t) => [
    uniqueIndex("membro_org_usuario_uq").on(t.organizacaoId, t.usuarioId),
    index("membro_usuario_idx").on(t.usuarioId),
  ],
);

// Cargo: um conjunto nomeado de permissões, montado pela empresa.
export const cargo = pgTable(
  "cargo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    descricao: text("descricao"),
    // Veio pronto no cadastro da empresa.
    deFabrica: boolean("de_fabrica").notNull().default(false),
    // O cargo master tem sempre todas as permissões do catálogo, inclusive
    // as que forem criadas depois. Não pode ser editado nem excluído.
    master: boolean("master").notNull().default(false),
    criadoEm,
  },
  (t) => [
    uniqueIndex("cargo_org_nome_uq").on(t.organizacaoId, t.nome),
    // No máximo um cargo master por empresa.
    uniqueIndex("cargo_org_master_uq")
      .on(t.organizacaoId)
      .where(sql`${t.master}`),
  ],
);

export const cargoPermissao = pgTable(
  "cargo_permissao",
  {
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    cargoId: uuid("cargo_id")
      .notNull()
      .references(() => cargo.id, { onDelete: "cascade" }),
    // Código do catálogo fixo, por exemplo "rondas.inspecionar".
    permissao: text("permissao").notNull(),
  },
  (t) => [primaryKey({ columns: [t.cargoId, t.permissao] })],
);

// Quem tem qual cargo, e onde. Sem unidade e sem edificação = empresa toda.
export const atribuicaoCargo = pgTable(
  "atribuicao_cargo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    membroId: uuid("membro_id")
      .notNull()
      .references(() => membro.id, { onDelete: "cascade" }),
    cargoId: uuid("cargo_id")
      .notNull()
      .references(() => cargo.id, { onDelete: "restrict" }),
    unidadeId: uuid("unidade_id").references(() => unidade.id, {
      onDelete: "cascade",
    }),
    edificacaoId: uuid("edificacao_id").references(() => edificacao.id, {
      onDelete: "cascade",
    }),
    criadoEm,
  },
  (t) => [index("atribuicao_membro_idx").on(t.membroId)],
);

// Permissão dada direto a uma pessoa, além do que o cargo dela traz.
export const permissaoAvulsa = pgTable(
  "permissao_avulsa",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    membroId: uuid("membro_id")
      .notNull()
      .references(() => membro.id, { onDelete: "cascade" }),
    permissao: text("permissao").notNull(),
    unidadeId: uuid("unidade_id").references(() => unidade.id, {
      onDelete: "cascade",
    }),
    edificacaoId: uuid("edificacao_id").references(() => edificacao.id, {
      onDelete: "cascade",
    }),
    criadoEm,
  },
  (t) => [index("permissao_avulsa_membro_idx").on(t.membroId)],
);
