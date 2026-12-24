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

// Reuniões e atas: a ata, quem participou, o que ficou decidido, cada versão
// do texto que foi publicada e quem assinou qual. A migração liga o isolamento
// por empresa, só deixa apagar ata e deliberação em rascunho e, nas versões e
// nas assinaturas, só deixa acrescentar.

const organizacaoId = () =>
  uuid("organizacao_id")
    .notNull()
    .references(() => organizacao.id, { onDelete: "cascade" });

const momento = (nome: string) => timestamp(nome, { withTimezone: true });
const criadoEm = () => momento("criado_em").notNull().defaultNow();

export const SITUACOES_DA_ATA = ["rascunho", "publicada", "cancelada"] as const;

export const ata = pgTable(
  "ata",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    /** Null no rascunho: o número sai na publicação, em sequência. */
    numero: integer("numero"),
    /** O dia da reunião. */
    data: date("data", { mode: "string" }).notNull(),
    titulo: text("titulo").notNull(),
    /** Texto simples, com quebras de linha. A tela nunca o trata como HTML. */
    texto: text("texto").notNull(),
    /** Sem unidade e sem edificação = a empresa inteira. */
    unidadeId: uuid("unidade_id"),
    edificacaoId: uuid("edificacao_id"),
    situacao: text("situacao", { enum: SITUACOES_DA_ATA })
      .notNull()
      .default("rascunho"),
    versao: integer("versao").notNull().default(1),
    /** 0 no rascunho, 1 ao publicar, mais 1 a cada retificação. */
    versaoDoTexto: integer("versao_do_texto").notNull().default(0),
    publicadaEm: momento("publicada_em"),
    canceladaEm: momento("cancelada_em"),
    criadoPor: text("criado_por").notNull(),
    /** A chave do envio que a criou: repetir o POST não cria outra. */
    chave: uuid("chave").notNull(),
    envio: text("envio").notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("ata_org_id_uq").on(t.organizacaoId, t.id),
    unique("ata_chave_uq").on(t.organizacaoId, t.chave),
    unique("ata_numero_uq").on(t.organizacaoId, t.numero),
    index("ata_data_idx").on(t.organizacaoId, t.data, t.id),
    // O teto conta as criadas nos últimos doze meses.
    index("ata_criado_em_idx").on(t.organizacaoId, t.criadoEm),
    foreignKey({
      name: "ata_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }),
    foreignKey({
      name: "ata_edificacao_fk",
      columns: [t.organizacaoId, t.unidadeId, t.edificacaoId],
      foreignColumns: [
        edificacao.organizacaoId,
        edificacao.unidadeId,
        edificacao.id,
      ],
    }).onUpdate("cascade"),
    check("ata_titulo_ck", sql`char_length(${t.titulo}) <= 120`),
    check("ata_texto_ck", sql`char_length(${t.texto}) <= 20000`),
    check(
      "ata_alcance_ck",
      sql`${t.edificacaoId} IS NULL OR ${t.unidadeId} IS NOT NULL`,
    ),
    check(
      "ata_situacao_ck",
      sql`${t.situacao} IN ('rascunho', 'publicada', 'cancelada')`,
    ),
    // Rascunho não tem número nem versão publicada; o resto tem os dois.
    check(
      "ata_numero_ck",
      sql`CASE WHEN ${t.situacao} = 'rascunho'
            THEN ${t.numero} IS NULL AND ${t.versaoDoTexto} = 0
            ELSE ${t.numero} IS NOT NULL AND ${t.numero} > 0 AND ${t.versaoDoTexto} > 0
          END`,
    ),
  ],
);

export const ataParticipante = pgTable(
  "ata_participante",
  {
    organizacaoId: organizacaoId(),
    ataId: uuid("ata_id").notNull(),
    membroId: uuid("membro_id").notNull(),
  },
  (t) => [
    unique("ata_participante_uq").on(t.organizacaoId, t.ataId, t.membroId),
    // Com a ata no fim: "as atas desta pessoa" e "esta pessoa está nesta ata?"
    // saem do mesmo índice, sem reler as outras atas dela a cada pergunta.
    index("ata_participante_membro_idx").on(
      t.organizacaoId,
      t.membroId,
      t.ataId,
    ),
    foreignKey({
      name: "ata_participante_ata_fk",
      columns: [t.organizacaoId, t.ataId],
      foreignColumns: [ata.organizacaoId, ata.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "ata_participante_membro_fk",
      columns: [t.organizacaoId, t.membroId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("cascade"),
  ],
);

export const ataDeliberacao = pgTable(
  "ata_deliberacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    ataId: uuid("ata_id").notNull(),
    ordem: integer("ordem").notNull(),
    texto: text("texto").notNull(),
    /** Null só se a conta do responsável foi apagada. */
    responsavelId: uuid("responsavel_id"),
    prazo: date("prazo", { mode: "string" }).notNull(),
    situacao: text("situacao", { enum: ["aberta", "concluida"] })
      .notNull()
      .default("aberta"),
    concluidaEm: momento("concluida_em"),
    concluidaPor: text("concluida_por"),
  },
  (t) => [
    unique("ata_deliberacao_org_id_uq").on(t.organizacaoId, t.id),
    index("ata_deliberacao_ata_idx").on(t.organizacaoId, t.ataId, t.ordem),
    index("ata_deliberacao_responsavel_idx").on(
      t.organizacaoId,
      t.responsavelId,
      t.ataId,
    ),
    foreignKey({
      name: "ata_deliberacao_ata_fk",
      columns: [t.organizacaoId, t.ataId],
      foreignColumns: [ata.organizacaoId, ata.id],
    }).onDelete("cascade"),
    // Na migração, apagar o membro só esvazia responsavel_id.
    foreignKey({
      name: "ata_deliberacao_responsavel_fk",
      columns: [t.organizacaoId, t.responsavelId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("set null"),
    check("ata_deliberacao_texto_ck", sql`char_length(${t.texto}) <= 1000`),
    check(
      "ata_deliberacao_situacao_ck",
      sql`${t.situacao} IN ('aberta', 'concluida')`,
    ),
  ],
);

/** O que foi publicado em cada versão. É o que cada assinatura aponta. */
export const ataVersao = pgTable(
  "ata_versao",
  {
    organizacaoId: organizacaoId(),
    ataId: uuid("ata_id").notNull(),
    versao: integer("versao").notNull(),
    titulo: text("titulo").notNull(),
    texto: text("texto").notNull(),
    criadoPor: text("criado_por").notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("ata_versao_uq").on(t.organizacaoId, t.ataId, t.versao),
    foreignKey({
      name: "ata_versao_ata_fk",
      columns: [t.organizacaoId, t.ataId],
      foreignColumns: [ata.organizacaoId, ata.id],
    }).onDelete("cascade"),
    check("ata_versao_titulo_ck", sql`char_length(${t.titulo}) <= 120`),
    check("ata_versao_texto_ck", sql`char_length(${t.texto}) <= 20000`),
  ],
);

export const ataAssinatura = pgTable(
  "ata_assinatura",
  {
    organizacaoId: organizacaoId(),
    ataId: uuid("ata_id").notNull(),
    /**
     * Nulo quando a conta da pessoa foi apagada: a assinatura fica. Nunca nasce
     * nulo: a regra `so_com_dono` da migração recusa.
     */
    membroId: uuid("membro_id"),
    /** O nome de quem assinou, como era na hora: sobrevive à conta. */
    nome: text("nome").notNull(),
    /** A versão do texto que a pessoa leu e assinou. */
    versaoDoTexto: integer("versao_do_texto").notNull(),
    assinadoEm: momento("assinado_em").notNull().defaultNow(),
  },
  (t) => [
    unique("ata_assinatura_uq").on(
      t.organizacaoId,
      t.ataId,
      t.membroId,
      t.versaoDoTexto,
    ),
    index("ata_assinatura_membro_idx").on(t.organizacaoId, t.membroId, t.ataId),
    // Só assina quem está na lista, e quem assinou não sai dela: sem ON DELETE,
    // tirar o participante falha. Apagar o membro tira a pessoa da lista e
    // deixa a assinatura, sem dono e com o nome guardado (a migração diz
    // "set null (membro_id)": a empresa da linha não se apaga).
    foreignKey({
      name: "ata_assinatura_participante_fk",
      columns: [t.organizacaoId, t.ataId, t.membroId],
      foreignColumns: [
        ataParticipante.organizacaoId,
        ataParticipante.ataId,
        ataParticipante.membroId,
      ],
    }),
    foreignKey({
      name: "ata_assinatura_membro_fk",
      columns: [t.organizacaoId, t.membroId],
      foreignColumns: [membro.organizacaoId, membro.id],
    }).onDelete("set null"),
    // A assinatura é de um texto que existe.
    foreignKey({
      name: "ata_assinatura_versao_fk",
      columns: [t.organizacaoId, t.ataId, t.versaoDoTexto],
      foreignColumns: [
        ataVersao.organizacaoId,
        ataVersao.ataId,
        ataVersao.versao,
      ],
    }).onDelete("cascade"),
  ],
);
