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
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { edificacao, organizacao } from "@/modulos/organizacoes/schema";
import type { ResultadoDaVistoria, TipoDeVistoria } from "./regras";

// Documentos de regularização, um por linha, sempre de uma edificação. A
// migração liga o isolamento por empresa e proíbe apagar: o que sai é
// arquivado. Toda ligação leva a empresa na chave, como nas outras tabelas.
//
// O ANEXO (o arquivo do documento) ainda não existe: o armazenamento não foi
// decidido. Quando for, entra como tabela própria apontando para cá (um
// documento, vários arquivos), sem mudar esta.

const momento = (nome: string) => timestamp(nome, { withTimezone: true });

export const documentoDeRegularizacao = pgTable(
  "documento_de_regularizacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    // Só o prédio: a unidade sai dele, e mover o prédio não mexe aqui.
    edificacaoId: uuid("edificacao_id").notNull(),
    tipo: text("tipo").notNull(),
    numero: text("numero"),
    orgao: text("orgao"),
    emitidoEm: date("emitido_em", { mode: "string" }),
    /** Null: não vence (projeto, ART). */
    venceEm: date("vence_em", { mode: "string" }),
    observacao: text("observacao"),
    /** O documento que entrou no lugar deste. Null: está em vigor. */
    substituidoPor: uuid("substituido_por"),
    arquivadoEm: momento("arquivado_em"),
    // Um uuid por formulário aberto e o resumo do pedido: o mesmo envio de
    // novo não registra outra vez.
    // O processo de que o documento saiu, quando saiu de um.
    processoId: uuid("processo_id"),
    chave: uuid("chave").notNull(),
    envio: text("envio").notNull(),
    versao: integer("versao").notNull().default(1),
    criadoEm: momento("criado_em").notNull().defaultNow(),
  },
  (t) => [
    unique("documento_de_regularizacao_org_id_uq").on(t.organizacaoId, t.id),
    unique("documento_de_regularizacao_chave_uq").on(t.organizacaoId, t.chave),
    foreignKey({
      name: "documento_de_regularizacao_edificacao_fk",
      columns: [t.organizacaoId, t.edificacaoId],
      foreignColumns: [edificacao.organizacaoId, edificacao.id],
    }),
    foreignKey({
      name: "documento_de_regularizacao_substituido_fk",
      columns: [t.organizacaoId, t.substituidoPor],
      foreignColumns: [t.organizacaoId, t.id],
    }),
    // Pela edificação se lista e se confere a chave estrangeira; pelo
    // vencimento, os alertas; pelo substituto, a volta ao arquivar.
    index("documento_de_regularizacao_edificacao_idx").on(
      t.organizacaoId,
      t.edificacaoId,
    ),
    index("documento_de_regularizacao_vence_idx").on(
      t.organizacaoId,
      t.venceEm,
    ),
    index("documento_de_regularizacao_substituido_idx").on(
      t.organizacaoId,
      t.substituidoPor,
    ),
    // A defesa da regra "um AVCB (e um CLCB) em vigor por prédio": se a
    // lógica errar, o banco recusa em vez de guardar dois valendo.
    uniqueIndex("documento_de_regularizacao_um_em_vigor_uq")
      .on(t.organizacaoId, t.edificacaoId, t.tipo)
      .where(
        sql`${t.tipo} IN ('avcb', 'clcb') AND ${t.arquivadoEm} IS NULL AND ${t.substituidoPor} IS NULL`,
      ),
    check(
      "documento_de_regularizacao_tipo_ck",
      sql`${t.tipo} IN ('avcb', 'clcb', 'pscip', 'art', 'laudo', 'atestado_de_brigada', 'outro')`,
    ),
    // Os tamanhos também aqui: a regra do servidor não é a única porta.
    check(
      "documento_de_regularizacao_tamanhos_ck",
      sql`char_length(${t.numero}) <= 60 AND char_length(${t.orgao}) <= 120 AND char_length(${t.observacao}) <= 500`,
    ),
    check(
      "documento_de_regularizacao_datas_ck",
      sql`${t.emitidoEm} IS NULL OR ${t.venceEm} IS NULL OR ${t.venceEm} > ${t.emitidoEm}`,
    ),
    check(
      "documento_de_regularizacao_substituido_ck",
      sql`${t.substituidoPor} IS NULL OR ${t.substituidoPor} <> ${t.id}`,
    ),
    foreignKey({
      name: "documento_de_regularizacao_processo_fk",
      columns: [t.organizacaoId, t.processoId],
      foreignColumns: [
        processoDeRegularizacao.organizacaoId,
        processoDeRegularizacao.id,
      ],
    }),
    // Um documento não arquivado por processo. Serve também para achá-lo.
    uniqueIndex("documento_de_regularizacao_processo_uq")
      .on(t.organizacaoId, t.processoId)
      .where(sql`${t.processoId} IS NOT NULL AND ${t.arquivadoEm} IS NULL`),
  ],
);

// O processo junto aos bombeiros. Um em aberto de cada tipo por prédio; as
// exigências e as vistorias virão em tabelas próprias, apontando para cá.
export const processoDeRegularizacao = pgTable(
  "processo_de_regularizacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    edificacaoId: uuid("edificacao_id").notNull(),
    tipo: text("tipo").notNull(),
    protocolo: text("protocolo"),
    orgao: text("orgao"),
    protocoladoEm: date("protocolado_em", { mode: "string" }),
    situacao: text("situacao").notNull().default("em_elaboracao"),
    arquivadoEm: momento("arquivado_em"),
    // Como no documento: o mesmo envio de novo não abre outro.
    chave: uuid("chave").notNull(),
    envio: text("envio").notNull(),
    versao: integer("versao").notNull().default(1),
    criadoEm: momento("criado_em").notNull().defaultNow(),
  },
  (t) => [
    unique("processo_de_regularizacao_org_id_uq").on(t.organizacaoId, t.id),
    unique("processo_de_regularizacao_chave_uq").on(t.organizacaoId, t.chave),
    foreignKey({
      name: "processo_de_regularizacao_edificacao_fk",
      columns: [t.organizacaoId, t.edificacaoId],
      foreignColumns: [edificacao.organizacaoId, edificacao.id],
    }),
    index("processo_de_regularizacao_edificacao_idx").on(
      t.organizacaoId,
      t.edificacaoId,
    ),
    uniqueIndex("processo_de_regularizacao_um_aberto_uq")
      .on(t.organizacaoId, t.edificacaoId, t.tipo)
      .where(
        sql`${t.situacao} IN ('em_elaboracao', 'em_analise') AND ${t.arquivadoEm} IS NULL`,
      ),
    check(
      "processo_de_regularizacao_tipo_ck",
      sql`${t.tipo} IN ('pscip', 'avcb', 'clcb')`,
    ),
    check(
      "processo_de_regularizacao_situacao_ck",
      sql`${t.situacao} IN ('em_elaboracao', 'em_analise', 'concluido', 'encerrado')`,
    ),
    check(
      "processo_de_regularizacao_tamanhos_ck",
      sql`char_length(${t.protocolo}) <= 60 AND char_length(${t.orgao}) <= 120`,
    ),
  ],
);

// O que o bombeiro exige num processo, com prazo.
export const exigenciaDoProcesso = pgTable(
  "exigencia_do_processo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    processoId: uuid("processo_id").notNull(),
    texto: text("texto").notNull(),
    prazo: date("prazo", { mode: "string" }),
    cumpridaEm: date("cumprida_em", { mode: "string" }),
    arquivadoEm: momento("arquivado_em"),
    chave: uuid("chave").notNull(),
    envio: text("envio").notNull(),
    versao: integer("versao").notNull().default(1),
    criadoEm: momento("criado_em").notNull().defaultNow(),
  },
  (t) => [
    unique("exigencia_do_processo_org_id_uq").on(t.organizacaoId, t.id),
    unique("exigencia_do_processo_chave_uq").on(t.organizacaoId, t.chave),
    foreignKey({
      name: "exigencia_do_processo_processo_fk",
      columns: [t.organizacaoId, t.processoId],
      foreignColumns: [
        processoDeRegularizacao.organizacaoId,
        processoDeRegularizacao.id,
      ],
    }),
    // Pelo processo se lista; pelo prazo, os alertas das que estão abertas.
    index("exigencia_do_processo_processo_idx").on(
      t.organizacaoId,
      t.processoId,
    ),
    index("exigencia_do_processo_prazo_idx")
      .on(t.organizacaoId, t.prazo)
      .where(sql`${t.cumpridaEm} IS NULL AND ${t.arquivadoEm} IS NULL`),
    check(
      "exigencia_do_processo_texto_ck",
      sql`char_length(${t.texto}) BETWEEN 1 AND 500`,
    ),
  ],
);

// As vistorias de um processo: as marcadas e as já feitas.
export const vistoriaDoProcesso = pgTable(
  "vistoria_do_processo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    processoId: uuid("processo_id").notNull(),
    data: date("data", { mode: "string" }).notNull(),
    tipo: text("tipo").$type<TipoDeVistoria>().notNull(),
    // Vazio: ainda não houve resposta.
    resultado: text("resultado").$type<ResultadoDaVistoria>(),
    observacao: text("observacao"),
    arquivadoEm: momento("arquivado_em"),
    chave: uuid("chave").notNull(),
    envio: text("envio").notNull(),
    versao: integer("versao").notNull().default(1),
    criadoEm: momento("criado_em").notNull().defaultNow(),
  },
  (t) => [
    unique("vistoria_do_processo_org_id_uq").on(t.organizacaoId, t.id),
    unique("vistoria_do_processo_chave_uq").on(t.organizacaoId, t.chave),
    foreignKey({
      name: "vistoria_do_processo_processo_fk",
      columns: [t.organizacaoId, t.processoId],
      foreignColumns: [
        processoDeRegularizacao.organizacaoId,
        processoDeRegularizacao.id,
      ],
    }),
    // Pelo processo se lista; pela data, os alertas das sem resultado.
    index("vistoria_do_processo_processo_idx").on(
      t.organizacaoId,
      t.processoId,
    ),
    index("vistoria_do_processo_data_idx")
      .on(t.organizacaoId, t.data)
      .where(sql`${t.resultado} IS NULL AND ${t.arquivadoEm} IS NULL`),
    check(
      "vistoria_do_processo_tipo_ck",
      sql`${t.tipo} IN ('interna', 'bombeiros', 'retorno')`,
    ),
    check(
      "vistoria_do_processo_resultado_ck",
      sql`${t.resultado} IN ('aprovada', 'com_exigencia', 'reprovada', 'nao_realizada')`,
    ),
    check(
      "vistoria_do_processo_observacao_ck",
      sql`char_length(${t.observacao}) <= 500`,
    ),
  ],
);
