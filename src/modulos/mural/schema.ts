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

// Avisos do mural e quem leu. A migração liga o isolamento por empresa, proíbe
// apagar aviso (arquiva-se) e, na leitura, só deixa acrescentar.

const organizacaoId = () =>
  uuid("organizacao_id")
    .notNull()
    .references(() => organizacao.id, { onDelete: "cascade" });

const momento = (nome: string) => timestamp(nome, { withTimezone: true });
const criadoEm = () => momento("criado_em").notNull().defaultNow();

export const aviso = pgTable(
  "aviso",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    titulo: text("titulo").notNull(),
    /** Texto simples, com quebras de linha. A tela nunca o trata como HTML. */
    texto: text("texto").notNull(),
    prioridade: text("prioridade", { enum: ["normal", "importante"] })
      .notNull()
      .default("normal"),
    valeDe: date("vale_de", { mode: "string" }).notNull(),
    /** Null: sem fim. O último dia entra. */
    valeAte: date("vale_ate", { mode: "string" }),
    /** Sem unidade e sem edificação = a empresa inteira. */
    unidadeId: uuid("unidade_id"),
    edificacaoId: uuid("edificacao_id"),
    arquivadoEm: momento("arquivado_em"),
    publicadoPor: text("publicado_por").notNull(),
    /** A chave do envio que o criou: repetir o POST não publica outro. */
    chave: uuid("chave").notNull(),
    envio: text("envio").notNull(),
    versao: integer("versao").notNull().default(1),
    /** A versão em que o título ou o texto mudaram pela última vez. */
    versaoDoTexto: integer("versao_do_texto").notNull().default(1),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("aviso_org_id_uq").on(t.organizacaoId, t.id),
    unique("aviso_chave_uq").on(t.organizacaoId, t.chave),
    index("aviso_vigencia_idx").on(t.organizacaoId, t.valeDe, t.id),
    foreignKey({
      name: "aviso_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }),
    foreignKey({
      name: "aviso_edificacao_fk",
      columns: [t.organizacaoId, t.unidadeId, t.edificacaoId],
      foreignColumns: [
        edificacao.organizacaoId,
        edificacao.unidadeId,
        edificacao.id,
      ],
    }).onUpdate("cascade"),
    check("aviso_titulo_ck", sql`char_length(${t.titulo}) <= 120`),
    check("aviso_texto_ck", sql`char_length(${t.texto}) <= 4000`),
    check(
      "aviso_alcance_ck",
      sql`${t.edificacaoId} IS NULL OR ${t.unidadeId} IS NOT NULL`,
    ),
    check(
      "aviso_prioridade_ck",
      sql`${t.prioridade} IN ('normal', 'importante')`,
    ),
    check(
      "aviso_vigencia_ck",
      sql`${t.valeAte} IS NULL OR ${t.valeAte} >= ${t.valeDe}`,
    ),
  ],
);

export const leituraDeAviso = pgTable(
  "leitura_de_aviso",
  {
    organizacaoId: organizacaoId(),
    avisoId: uuid("aviso_id").notNull(),
    membroId: uuid("membro_id").notNull(),
    /** A versão do aviso que a pessoa viu: cada uma lida é uma linha. */
    versao: integer("versao").notNull(),
    lidoEm: momento("lido_em").notNull().defaultNow(),
  },
  (t) => [
    unique("leitura_de_aviso_uq").on(
      t.organizacaoId,
      t.avisoId,
      t.membroId,
      t.versao,
    ),
    index("leitura_de_aviso_membro_idx").on(t.organizacaoId, t.membroId),
    foreignKey({
      name: "leitura_de_aviso_aviso_fk",
      columns: [t.organizacaoId, t.avisoId],
      foreignColumns: [aviso.organizacaoId, aviso.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "leitura_de_aviso_membro_fk",
      columns: [t.organizacaoId, t.membroId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("cascade"),
  ],
);
