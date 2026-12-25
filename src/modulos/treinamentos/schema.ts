import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  edificacao,
  membro,
  organizacao,
  unidade,
} from "@/modulos/organizacoes/schema";

// Treinamentos e presença. A migração liga o isolamento por empresa e proíbe
// apagar tipo e treinamento: o que sai é arquivado ou cancelado.
// Toda ligação leva a empresa na chave, como nas outras tabelas.

const organizacaoId = () =>
  uuid("organizacao_id")
    .notNull()
    .references(() => organizacao.id, { onDelete: "cascade" });

const momento = (nome: string) => timestamp(nome, { withTimezone: true });
const criadoEm = () => momento("criado_em").notNull().defaultNow();

export const tipoDeTreinamento = pgTable(
  "tipo_de_treinamento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    nome: text("nome").notNull(),
    /** Null: sem validade. */
    validadeMeses: integer("validade_meses").default(12),
    arquivadoEm: momento("arquivado_em"),
    versao: integer("versao").notNull().default(1),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("tipo_de_treinamento_org_id_uq").on(t.organizacaoId, t.id),
    check(
      "tipo_de_treinamento_validade_ck",
      sql`${t.validadeMeses} IS NULL OR ${t.validadeMeses} BETWEEN 1 AND 120`,
    ),
  ],
);

export const treinamento = pgTable(
  "treinamento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    tipoId: uuid("tipo_id").notNull(),
    data: date("data", { mode: "string" }).notNull(),
    cargaHoraria: integer("carga_horaria").notNull(),
    // Um dos dois, ou nenhum se a conta do instrutor foi apagada.
    instrutorId: uuid("instrutor_id"),
    instrutorNome: text("instrutor_nome"),
    /** Sem unidade e sem edificação = da empresa inteira. */
    unidadeId: uuid("unidade_id"),
    edificacaoId: uuid("edificacao_id"),
    /** Copiada do tipo: editar o tipo não muda certificado já dado. */
    validadeMeses: integer("validade_meses"),
    situacao: text("situacao", { enum: ["aberto", "fechado", "cancelado"] })
      .notNull()
      .default("aberto"),
    /** A chave do envio que o criou: repetir o POST não cria outro. */
    chave: uuid("chave").notNull(),
    /** Resumo do que foi pedido, para a mesma chave não valer outra coisa. */
    envio: text("envio").notNull(),
    versao: integer("versao").notNull().default(1),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("treinamento_org_id_uq").on(t.organizacaoId, t.id),
    unique("treinamento_chave_uq").on(t.organizacaoId, t.chave),
    index("treinamento_data_idx").on(t.organizacaoId, t.data, t.id),
    // "Esta pessoa é instrutora de algum treinamento?": o menu pergunta em
    // toda página, e a chave abaixo procura o mesmo par ao apagar um membro.
    // Só as linhas com instrutor da casa: as outras nunca são procuradas.
    index("treinamento_instrutor_idx")
      .on(t.organizacaoId, t.instrutorId)
      .where(sql`${t.instrutorId} IS NOT NULL`),
    foreignKey({
      name: "treinamento_tipo_fk",
      columns: [t.organizacaoId, t.tipoId],
      foreignColumns: [tipoDeTreinamento.organizacaoId, tipoDeTreinamento.id],
    }),
    // Na migração, apagar o membro só esvazia instrutor_id.
    foreignKey({
      name: "treinamento_instrutor_fk",
      columns: [t.organizacaoId, t.instrutorId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("set null"),
    foreignKey({
      name: "treinamento_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }),
    foreignKey({
      name: "treinamento_edificacao_fk",
      columns: [t.organizacaoId, t.unidadeId, t.edificacaoId],
      foreignColumns: [
        edificacao.organizacaoId,
        edificacao.unidadeId,
        edificacao.id,
      ],
    }).onUpdate("cascade"),
    check(
      "treinamento_alcance_ck",
      sql`${t.edificacaoId} IS NULL OR ${t.unidadeId} IS NOT NULL`,
    ),
    check(
      "treinamento_instrutor_ck",
      sql`${t.instrutorId} IS NULL OR ${t.instrutorNome} IS NULL`,
    ),
    check(
      "treinamento_situacao_ck",
      sql`${t.situacao} IN ('aberto', 'fechado', 'cancelado')`,
    ),
  ],
);

export const participacao = pgTable(
  "participacao",
  {
    organizacaoId: organizacaoId(),
    treinamentoId: uuid("treinamento_id").notNull(),
    membroId: uuid("membro_id").notNull(),
    /** Null: ainda não marcada. */
    presenca: text("presenca", { enum: ["presente", "ausente"] }),
    marcadaPor: text("marcada_por"),
    marcadaEm: momento("marcada_em"),
  },
  (t) => [
    unique("participacao_uq").on(t.organizacaoId, t.treinamentoId, t.membroId),
    index("participacao_membro_idx").on(t.organizacaoId, t.membroId),
    foreignKey({
      name: "participacao_treinamento_fk",
      columns: [t.organizacaoId, t.treinamentoId],
      foreignColumns: [treinamento.organizacaoId, treinamento.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "participacao_membro_fk",
      columns: [t.organizacaoId, t.membroId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("cascade"),
    check(
      "participacao_presenca_ck",
      sql`${t.presenca} IS NULL OR ${t.presenca} IN ('presente', 'ausente')`,
    ),
  ],
);
