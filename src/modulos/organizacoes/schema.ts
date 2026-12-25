import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "@/modulos/identidade/schema";

// Toda tabela daqui tem organizacao_id e fica atrás do isolamento por
// empresa (RLS), definido nas migrações 0001 e 0003.
//
// As chaves estrangeiras entre tabelas de empresa incluem organizacao_id:
// a conferência de FK do Postgres ignora o RLS, e uma FK só pelo id
// aceitaria apontar para o registro de outra empresa.

const criadoEm = timestamp("criado_em", { withTimezone: true })
  .notNull()
  .defaultNow();

// Posição entre os irmãos e quando foi arquivado (nada da estrutura se apaga).
// Quem mexe nas duas é o módulo estrutura; as tabelas ficam aqui porque são o
// alcance das permissões.
const ordem = integer("ordem").notNull().default(0);
const arquivadoEm = timestamp("arquivado_em", { withTimezone: true });

export const organizacao = pgTable("organizacao", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  criadoEm,
  // Preenchida quer dizer SUSPENSA pela plataforma. Só o dono do banco grava:
  // a aplicação não tem UPDATE nesta coluna (migração 0039).
  suspensaDesde: timestamp("suspensa_desde", { withTimezone: true }),
});

export const unidade = pgTable(
  "unidade",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    ordem,
    arquivadoEm,
    criadoEm,
  },
  (t) => [
    index("unidade_org_idx").on(t.organizacaoId),
    unique("unidade_org_id_uq").on(t.organizacaoId, t.id),
  ],
);

export const edificacao = pgTable(
  "edificacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    unidadeId: uuid("unidade_id").notNull(),
    nome: text("nome").notNull(),
    ordem,
    arquivadoEm,
    criadoEm,
    // O prédio precisa de AVCB ou CLCB até alguém dispensar (vazio: precisa).
    // Quem e quando; o histórico fica na auditoria.
    avcbDispensadoEm: timestamp("avcb_dispensado_em", { withTimezone: true }),
    avcbDispensadoPor: text("avcb_dispensado_por").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("edificacao_unidade_idx").on(t.unidadeId),
    unique("edificacao_org_id_uq").on(t.organizacaoId, t.id),
    unique("edificacao_org_unidade_id_uq").on(
      t.organizacaoId,
      t.unidadeId,
      t.id,
    ),
    foreignKey({
      name: "edificacao_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }).onDelete("cascade"),
  ],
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
    // "convidado": cadastrado pela empresa, ainda sem o primeiro acesso.
    // Só "ativo" dá acesso.
    situacao: text("situacao", { enum: ["convidado", "ativo", "suspenso"] })
      .notNull()
      .default("ativo"),
    // Só em suspenso: para onde voltar. Quem nunca entrou volta a "convidado".
    situacaoAnterior: text("situacao_anterior", {
      enum: ["convidado", "ativo"],
    }),
    // Nome digitado pela empresa. Sem ele, vale o nome da conta.
    nome: text("nome"),
    // Sempre falso, e ninguém grava: existe só para a chave abaixo. Ver
    // `membro_nunca_da_plataforma_fk`.
    contaDaPlataforma: boolean("conta_da_plataforma").notNull().default(false),
    criadoEm,
  },
  (t) => [
    // A conta da plataforma (super admin) nunca tem vínculo com empresa. O
    // par (conta, falso) tem de existir em `user`: vínculo novo de conta
    // marcada não acha o par, e marcar uma conta que tem vínculo deixaria o
    // vínculo sem par. O banco recusa os dois.
    //
    // É chave, e não gatilho, de propósito: um gatilho leria `membro` sob o
    // isolamento por empresa e, sem a empresa certa no contexto, não acharia
    // o vínculo e deixaria passar. A conferência de chave não passa pelo
    // isolamento.
    check("membro_nunca_da_plataforma_ck", sql`${t.contaDaPlataforma} = false`),
    foreignKey({
      name: "membro_nunca_da_plataforma_fk",
      columns: [t.usuarioId, t.contaDaPlataforma],
      foreignColumns: [user.id, user.superAdmin],
    }).onDelete("cascade"),
    uniqueIndex("membro_org_usuario_uq").on(t.organizacaoId, t.usuarioId),
    index("membro_usuario_idx").on(t.usuarioId),
    unique("membro_org_id_uq").on(t.organizacaoId, t.id),
    check(
      "membro_situacao_ck",
      sql`${t.situacao} IN ('convidado', 'ativo', 'suspenso')`,
    ),
    check(
      "membro_situacao_anterior_ck",
      sql`${t.situacaoAnterior} IN ('convidado', 'ativo')`,
    ),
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
    unique("cargo_org_id_uq").on(t.organizacaoId, t.id),
  ],
);

export const cargoPermissao = pgTable(
  "cargo_permissao",
  {
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    cargoId: uuid("cargo_id").notNull(),
    // Código do catálogo fixo, por exemplo "rondas.inspecionar".
    permissao: text("permissao").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.cargoId, t.permissao] }),
    foreignKey({
      name: "cargo_permissao_cargo_fk",
      columns: [t.organizacaoId, t.cargoId],
      foreignColumns: [cargo.organizacaoId, cargo.id],
    }).onDelete("cascade"),
  ],
);

// Quem tem qual cargo, e onde. Sem unidade e sem edificação = empresa toda.
export const atribuicaoCargo = pgTable(
  "atribuicao_cargo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    membroId: uuid("membro_id").notNull(),
    cargoId: uuid("cargo_id").notNull(),
    unidadeId: uuid("unidade_id"),
    edificacaoId: uuid("edificacao_id"),
    criadoEm,
  },
  (t) => [
    index("atribuicao_membro_idx").on(t.membroId),
    // Sem um índice que comece pela empresa, a árvore da brigada, as pessoas
    // de um lugar e "quem tem este cargo" liam as atribuições de TODAS as
    // empresas e descartavam as dos outros. Um índice só serve as quatro
    // consultas: outro, por cargo, foi medido e não acrescenta.
    index("atribuicao_lugar_idx").on(
      t.organizacaoId,
      t.unidadeId,
      t.edificacaoId,
    ),
    foreignKey({
      name: "atribuicao_cargo_membro_fk",
      columns: [t.organizacaoId, t.membroId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "atribuicao_cargo_cargo_fk",
      columns: [t.organizacaoId, t.cargoId],
      foreignColumns: [cargo.organizacaoId, cargo.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "atribuicao_cargo_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }).onDelete("cascade"),
    // O mesmo cargo não se repete no mesmo lugar. `NULLS NOT DISTINCT`: sem
    // isso, a empresa inteira (nulos) se repetiria.
    unique("atribuicao_cargo_uq")
      .on(t.membroId, t.cargoId, t.unidadeId, t.edificacaoId)
      .nullsNotDistinct(),
    // Sem unidade, a FK abaixo não é conferida; o CHECK fecha essa fresta.
    foreignKey({
      name: "atribuicao_cargo_edificacao_fk",
      columns: [t.organizacaoId, t.unidadeId, t.edificacaoId],
      foreignColumns: [
        edificacao.organizacaoId,
        edificacao.unidadeId,
        edificacao.id,
      ],
    })
      .onDelete("cascade")
      // Edificação que muda de unidade leva junto o cargo dado só nela.
      .onUpdate("cascade"),
    check(
      "atribuicao_cargo_alcance_ck",
      sql`${t.edificacaoId} IS NULL OR ${t.unidadeId} IS NOT NULL`,
    ),
  ],
);

// Permissão dada direto a uma pessoa, além do que o cargo dela traz.
export const permissaoAvulsa = pgTable(
  "permissao_avulsa",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    membroId: uuid("membro_id").notNull(),
    permissao: text("permissao").notNull(),
    unidadeId: uuid("unidade_id"),
    edificacaoId: uuid("edificacao_id"),
    criadoEm,
  },
  (t) => [
    index("permissao_avulsa_membro_idx").on(t.membroId),
    foreignKey({
      name: "permissao_avulsa_membro_fk",
      columns: [t.organizacaoId, t.membroId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "permissao_avulsa_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }).onDelete("cascade"),
    // Sem unidade, a FK abaixo não é conferida; o CHECK fecha essa fresta.
    foreignKey({
      name: "permissao_avulsa_edificacao_fk",
      columns: [t.organizacaoId, t.unidadeId, t.edificacaoId],
      foreignColumns: [
        edificacao.organizacaoId,
        edificacao.unidadeId,
        edificacao.id,
      ],
    })
      .onDelete("cascade")
      // Edificação que muda de unidade leva junto o cargo dado só nela.
      .onUpdate("cascade"),
    check(
      "permissao_avulsa_alcance_ck",
      sql`${t.edificacaoId} IS NULL OR ${t.unidadeId} IS NOT NULL`,
    ),
  ],
);

// Convite por e-mail ainda não aceito. Aceitar ou cancelar apaga a linha (o
// histórico fica na auditoria), então o link só funciona uma vez.
export const convite = pgTable(
  "convite",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    nome: text("nome").notNull(),
    // Cargo que a pessoa recebe ao aceitar, e onde. Sem unidade e sem
    // edificação = empresa toda.
    cargoId: uuid("cargo_id"),
    unidadeId: uuid("unidade_id"),
    edificacaoId: uuid("edificacao_id"),
    // Só o resumo do token: o token existe apenas no e-mail enviado.
    tokenHash: text("token_hash").notNull().unique(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    // O provedor recusou o último e-mail: a tela oferece reenviar.
    envioFalhou: boolean("envio_falhou").notNull().default(false),
    criadoPor: text("criado_por").references(() => user.id, {
      onDelete: "set null",
    }),
    criadoEm,
  },
  (t) => [
    uniqueIndex("convite_org_email_uq").on(t.organizacaoId, t.email),
    foreignKey({
      name: "convite_cargo_fk",
      columns: [t.organizacaoId, t.cargoId],
      foreignColumns: [cargo.organizacaoId, cargo.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "convite_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "convite_edificacao_fk",
      columns: [t.organizacaoId, t.unidadeId, t.edificacaoId],
      foreignColumns: [
        edificacao.organizacaoId,
        edificacao.unidadeId,
        edificacao.id,
      ],
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    check(
      "convite_alcance_ck",
      sql`${t.edificacaoId} IS NULL OR ${t.unidadeId} IS NOT NULL`,
    ),
  ],
);
