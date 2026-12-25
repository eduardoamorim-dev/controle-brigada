import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { equipamento } from "@/modulos/equipamentos/schema";
import {
  edificacao,
  organizacao,
  unidade,
} from "@/modulos/organizacoes/schema";
import type { Item } from "./checklists";

// Rondas, inspeções, checklists, fotos e não-conformidades. A migração que cria
// estas tabelas liga o isolamento por empresa, proíbe apagar e, nas que só
// recebem linhas, proíbe alterar (docs/design/rondas.md, seção 15).
//
// Toda ligação com equipamento, unidade ou edificação inclui a empresa na
// chave: o banco não deixa uma linha apontar para o que é de outra.

const organizacaoId = () =>
  uuid("organizacao_id")
    .notNull()
    .references(() => organizacao.id, { onDelete: "cascade" });

const momento = (nome: string) => timestamp(nome, { withTimezone: true });
const criadoEm = () => momento("criado_em").notNull().defaultNow();

/** O que se repete. Uma ativa por tipo e unidade. */
export const programacao = pgTable(
  "programacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    unidadeId: uuid("unidade_id").notNull(),
    tipo: text("tipo").notNull(),
    // Null: todas, inclusive as que forem criadas depois.
    edificacaoIds: jsonb("edificacao_ids").$type<string[] | null>(),
    repeticao: integer("repeticao").notNull(),
    dia: integer("dia"),
    mesInicial: text("mes_inicial").notNull(),
    /** Até que mês se conferiu se há ronda pulada. */
    conferidaAte: text("conferida_ate"),
    definirPorPavimento: boolean("definir_por_pavimento")
      .notNull()
      .default(false),
    paradaEm: momento("parada_em"),
    versao: integer("versao").notNull().default(1),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("programacao_org_id_uq").on(t.organizacaoId, t.id),
    uniqueIndex("programacao_ativa_uq")
      .on(t.organizacaoId, t.unidadeId, t.tipo)
      .where(sql`parada_em is null`),
    foreignKey({
      name: "programacao_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }),
  ],
);

/** A lista de um mês. O alcance e o "fazer até" são copiados ao nascer. */
export const ronda = pgTable(
  "ronda",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    programacaoId: uuid("programacao_id").notNull(),
    unidadeId: uuid("unidade_id").notNull(),
    tipo: text("tipo").notNull(),
    mes: text("mes").notNull(),
    fazerAte: date("fazer_ate").notNull(),
    // Copiado: mudar a programação não muda o mês corrente.
    edificacaoIds: jsonb("edificacao_ids").$type<string[] | null>(),
    // Preenchido pela tarefa das 2h; a leitura não depende dele.
    fechadaEm: momento("fechada_em"),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("ronda_org_id_uq").on(t.organizacaoId, t.id),
    // Uma por tipo, unidade e mês, mesmo que a criação rode duas vezes.
    unique("ronda_mes_uq").on(t.organizacaoId, t.unidadeId, t.tipo, t.mes),
    index("ronda_por_mes_idx").on(t.organizacaoId, t.mes),
    foreignKey({
      name: "ronda_programacao_fk",
      columns: [t.organizacaoId, t.programacaoId],
      foreignColumns: [programacao.organizacaoId, programacao.id],
    }),
    foreignKey({
      name: "ronda_unidade_fk",
      columns: [t.organizacaoId, t.unidadeId],
      foreignColumns: [unidade.organizacaoId, unidade.id],
    }),
  ],
);

/**
 * Quem faz cada pavimento (o local de primeiro nível). Sem linha: livre.
 * `definido`: o chefe escolheu; senão, é quem "pegou".
 */
export const rondaPavimento = pgTable(
  "ronda_pavimento",
  {
    organizacaoId: organizacaoId(),
    rondaId: uuid("ronda_id").notNull(),
    pavimentoId: uuid("pavimento_id").notNull(),
    edificacaoId: uuid("edificacao_id").notNull(),
    definido: boolean("definido").notNull().default(false),
    // Vazio: ficou livre de novo. A linha não se apaga.
    membroIds: jsonb("membro_ids").$type<string[]>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.rondaId, t.pavimentoId] }),
    foreignKey({
      name: "ronda_pavimento_ronda_fk",
      columns: [t.organizacaoId, t.rondaId],
      foreignColumns: [ronda.organizacaoId, ronda.id],
    }),
    foreignKey({
      name: "ronda_pavimento_edificacao_fk",
      columns: [t.organizacaoId, t.edificacaoId],
      foreignColumns: [edificacao.organizacaoId, edificacao.id],
    }),
  ],
);

/** A lista guardada quando o mês fecha: como estava naquele dia. */
export const rondaItemFechado = pgTable(
  "ronda_item_fechado",
  {
    organizacaoId: organizacaoId(),
    rondaId: uuid("ronda_id").notNull(),
    equipamentoId: uuid("equipamento_id").notNull(),
    edificacaoId: uuid("edificacao_id").notNull(),
    codigo: text("codigo").notNull(),
    descricao: text("descricao").notNull(),
    caminho: jsonb("caminho").$type<string[]>().notNull(),
    /** O prédio do fim do mês não foi achado: o que está aqui é aproximado. */
    lugarIncerto: boolean("lugar_incerto").notNull().default(false),
    resultado: text("resultado", {
      enum: ["conforme", "nao_conforme", "sem_acesso", "pendente"],
    }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.rondaId, t.equipamentoId] }),
    index("ronda_item_equipamento_idx").on(t.organizacaoId, t.equipamentoId),
    foreignKey({
      name: "ronda_item_ronda_fk",
      columns: [t.organizacaoId, t.rondaId],
      foreignColumns: [ronda.organizacaoId, ronda.id],
    }),
    foreignKey({
      name: "ronda_item_equipamento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }),
  ],
);

/** Versões publicadas: só se acrescenta. A 1 é a cópia do modelo. */
export const checklist = pgTable(
  "checklist",
  {
    organizacaoId: organizacaoId(),
    tipo: text("tipo").notNull(),
    versao: integer("versao").notNull(),
    itens: jsonb("itens").$type<Item[]>().notNull(),
    // Null na cópia do modelo.
    publicadoPor: text("publicado_por"),
    publicadoEm: criadoEm(),
  },
  (t) => [primaryKey({ columns: [t.organizacaoId, t.tipo, t.versao] })],
);

export const checklistRascunho = pgTable(
  "checklist_rascunho",
  {
    organizacaoId: organizacaoId(),
    tipo: text("tipo").notNull(),
    // Null: publicado ou descartado.
    itens: jsonb("itens").$type<Item[] | null>(),
    alteradoPor: text("alterado_por"),
    // Contra duas pessoas editando ao mesmo tempo.
    versao: integer("versao").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.organizacaoId, t.tipo] })],
);

export type RespostaGravada = {
  itemId: string;
  resposta: "conforme" | "nao_conforme" | "nao_se_aplica";
  /** Exigido no "não se aplica" de item crítico. */
  porque?: string;
  observacao?: string;
  fotoIds?: string[];
};

export const inspecao = pgTable(
  "inspecao",
  {
    // Criado no aparelho: repetir o envio não duplica.
    id: uuid("id").primaryKey(),
    organizacaoId: organizacaoId(),
    rondaId: uuid("ronda_id").notNull(),
    equipamentoId: uuid("equipamento_id").notNull(),
    edificacaoId: uuid("edificacao_id").notNull(),
    pavimentoId: uuid("pavimento_id").notNull(),
    checklistVersao: integer("checklist_versao").notNull(),
    respostas: jsonb("respostas").$type<RespostaGravada[]>().notNull(),
    naoConformes: integer("nao_conformes").notNull(),
    observacao: text("observacao"),
    atorUsuarioId: text("ator_usuario_id").notNull(),
    comecouEm: momento("comecou_em").notNull(),
    salvaEm: criadoEm(),
    aberta: text("aberta", { enum: ["lista", "qr"] }).notNull(),
    // HMAC do pedido: mesmo id com outras respostas é recusado.
    resumo: text("resumo").notNull(),
    // As duas únicas colunas que mudam depois.
    substituidaPor: uuid("substituida_por"),
    motivoDaSubstituicao: text("motivo_da_substituicao"),
    // Por onde chegou: pela tela, com sinal, ou pela fila do aparelho, na
    // volta de um lugar sem sinal. As anteriores a esta coluna são "tela".
    origem: text("origem", { enum: ["tela", "fila"] })
      .notNull()
      .default("tela"),
    // Só na que veio da fila: quando a pessoa concluiu, já conferida pelo
    // servidor (pacote.ts). Vazia: vale a hora da chegada. `salvaEm` continua
    // sendo a hora de toda regra; esta é só para mostrar.
    feitaEm: momento("feita_em"),
  },
  (t) => [
    check("inspecao_origem_ck", sql`${t.origem} in ('tela', 'fila')`),
    check(
      "inspecao_feita_so_da_fila_ck",
      sql`${t.feitaEm} is null or ${t.origem} = 'fila'`,
    ),
    // Nunca depois da chegada, nem mais velha que a fila aceita (7 dias, com
    // um de folga).
    check(
      "inspecao_feita_antes_da_chegada_ck",
      sql`${t.feitaEm} is null or (${t.feitaEm} <= ${t.salvaEm} and ${t.feitaEm} >= ${t.salvaEm} - interval '8 days')`,
    ),
    unique("inspecao_org_id_uq").on(t.organizacaoId, t.id),
    // Uma válida por equipamento e ronda: se duas pessoas salvam, vale a
    // primeira.
    uniqueIndex("inspecao_valida_uq")
      .on(t.organizacaoId, t.rondaId, t.equipamentoId)
      .where(sql`substituida_por is null`),
    index("inspecao_ronda_idx").on(t.organizacaoId, t.rondaId),
    index("inspecao_equipamento_idx").on(
      t.organizacaoId,
      t.equipamentoId,
      t.salvaEm,
    ),
    foreignKey({
      name: "inspecao_ronda_fk",
      columns: [t.organizacaoId, t.rondaId],
      foreignColumns: [ronda.organizacaoId, ronda.id],
    }),
    foreignKey({
      name: "inspecao_equipamento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }),
  ],
);

/**
 * A foto nasce presa a um equipamento, à empresa e a quem enviou; só essa
 * pessoa a usa, uma vez.
 */
export const foto = pgTable(
  "foto",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    equipamentoId: uuid("equipamento_id").notNull(),
    edificacaoId: uuid("edificacao_id").notNull(),
    enviadaPor: text("enviada_por").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    daGaleria: boolean("da_galeria").notNull().default(false),
    // A quem ela pertence, depois de usada.
    usadaEm: momento("usada_em"),
    inspecaoId: uuid("inspecao_id"),
    justificativaId: uuid("justificativa_id"),
    naoConformidadeId: uuid("nao_conformidade_id"),
    // Não usada em 24 horas: o arquivo sai do armazenamento, a linha fica.
    descartadaEm: momento("descartada_em"),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("foto_org_id_uq").on(t.organizacaoId, t.id),
    index("foto_inspecao_idx").on(t.organizacaoId, t.inspecaoId),
    index("foto_justificativa_idx").on(t.organizacaoId, t.justificativaId),
    index("foto_nc_idx").on(t.organizacaoId, t.naoConformidadeId),
    index("foto_solta_idx")
      .on(t.organizacaoId, t.criadoEm)
      .where(sql`usada_em is null and descartada_em is null`),
    foreignKey({
      name: "foto_equipamento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }),
  ],
);

export const justificativa = pgTable(
  "justificativa",
  {
    id: uuid("id").primaryKey(),
    organizacaoId: organizacaoId(),
    rondaId: uuid("ronda_id").notNull(),
    equipamentoId: uuid("equipamento_id").notNull(),
    edificacaoId: uuid("edificacao_id").notNull(),
    motivo: text("motivo").notNull(),
    observacao: text("observacao"),
    situacao: text("situacao", { enum: ["pendente", "aceita", "recusada"] })
      .notNull()
      .default("pendente"),
    porUsuarioId: text("por_usuario_id").notNull(),
    criadoEm: criadoEm(),
    respondidaPor: text("respondida_por"),
    respondidaEm: momento("respondida_em"),
    // "O que falta fazer?", na recusa.
    recado: text("recado"),
    resumo: text("resumo").notNull(),
  },
  (t) => [
    index("justificativa_ronda_idx").on(t.organizacaoId, t.rondaId),
    check(
      "justificativa_motivo_ck",
      sql`${t.motivo} IN ('porta_trancada','passagem_bloqueada','area_interditada','nao_encontrado','outro')`,
    ),
    uniqueIndex("justificativa_pendente_uq")
      .on(t.organizacaoId, t.rondaId, t.equipamentoId)
      .where(sql`situacao = 'pendente'`),
    foreignKey({
      name: "justificativa_ronda_fk",
      columns: [t.organizacaoId, t.rondaId],
      foreignColumns: [ronda.organizacaoId, ronda.id],
    }),
    foreignKey({
      name: "justificativa_equipamento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }),
  ],
);

export const naoConformidade = pgTable(
  "nao_conformidade",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    // Em sequência por empresa, dado na fila.
    numero: integer("numero").notNull(),
    equipamentoId: uuid("equipamento_id").notNull(),
    edificacaoId: uuid("edificacao_id").notNull(),
    // O id do item do checklist, que não muda entre versões. Null: aberta à mão.
    itemId: text("item_id"),
    titulo: text("titulo").notNull(),
    gravidade: text("gravidade", {
      enum: ["alta", "media", "baixa"],
    }).notNull(),
    situacao: text("situacao", {
      enum: ["aberta", "em_atendimento", "concluida"],
    })
      .notNull()
      .default("aberta"),
    // Um membro da empresa, conferido ao gravar. Sem chave no banco: ela
    // impediria remover a pessoa da empresa.
    responsavelId: uuid("responsavel_id"),
    prazo: date("prazo"),
    inspecaoId: uuid("inspecao_id"),
    rondaId: uuid("ronda_id"),
    observacao: text("observacao"),
    conclusao: text("conclusao", { enum: ["resolvido", "engano"] }),
    oQueFoiFeito: text("o_que_foi_feito"),
    abertaPor: text("aberta_por").notNull(),
    criadoEm: criadoEm(),
    concluidaEm: momento("concluida_em"),
    versao: integer("versao").notNull().default(1),
  },
  (t) => [
    unique("nc_org_id_uq").on(t.organizacaoId, t.id),
    unique("nc_numero_uq").on(t.organizacaoId, t.numero),
    // Uma aberta por equipamento e problema.
    uniqueIndex("nc_aberta_uq")
      .on(t.organizacaoId, t.equipamentoId, t.itemId)
      .where(sql`situacao <> 'concluida' and item_id is not null`),
    index("nc_situacao_idx").on(t.organizacaoId, t.situacao),
    foreignKey({
      name: "nc_equipamento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }),
  ],
);

/** Só de acréscimo. */
export const ncAndamento = pgTable(
  "nc_andamento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    naoConformidadeId: uuid("nao_conformidade_id").notNull(),
    acao: text("acao").notNull(),
    dados: jsonb("dados").$type<Record<string, unknown>>(),
    // O que a pessoa escreveu fica aqui e não vai para a auditoria.
    texto: text("texto"),
    atorUsuarioId: text("ator_usuario_id"),
    criadoEm: criadoEm(),
  },
  (t) => [
    index("nc_andamento_idx").on(t.organizacaoId, t.naoConformidadeId),
    foreignKey({
      name: "nc_andamento_fk",
      columns: [t.organizacaoId, t.naoConformidadeId],
      foreignColumns: [naoConformidade.organizacaoId, naoConformidade.id],
    }),
  ],
);

/** A falha não crítica que o chefe decidiu deixar só registrada. */
export const falhaDispensada = pgTable(
  "falha_dispensada",
  {
    organizacaoId: organizacaoId(),
    inspecaoId: uuid("inspecao_id").notNull(),
    itemId: text("item_id").notNull(),
    porUsuarioId: text("por_usuario_id").notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    primaryKey({ columns: [t.inspecaoId, t.itemId] }),
    foreignKey({
      name: "falha_dispensada_inspecao_fk",
      columns: [t.organizacaoId, t.inspecaoId],
      foreignColumns: [inspecao.organizacaoId, inspecao.id],
    }),
  ],
);
