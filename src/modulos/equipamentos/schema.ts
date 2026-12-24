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
  uuid,
} from "drizzle-orm/pg-core";
import { local } from "@/modulos/estrutura/schema";
import { organizacao } from "@/modulos/organizacoes/schema";
import type { Atributos } from "./atributos";
import { PRAZOS, SITUACOES, TIPOS } from "./regras";

// Equipamentos e prazos. Isolamento por empresa e proibição de apagar estão na
// migração que cria estas tabelas.

const organizacaoId = () =>
  uuid("organizacao_id")
    .notNull()
    .references(() => organizacao.id, { onDelete: "cascade" });

const criadoEm = () =>
  timestamp("criado_em", { withTimezone: true }).notNull().defaultNow();

export const equipamento = pgTable(
  "equipamento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    // A unidade vem da edificação, que pode mudar de unidade.
    edificacaoId: uuid("edificacao_id").notNull(),
    localId: uuid("local_id").notNull(),
    tipo: text("tipo", { enum: TIPOS }).notNull(),
    codigo: text("codigo").notNull(),
    // O código em maiúsculas, para não repetir, e a forma que ordena.
    codigoChave: text("codigo_chave").notNull(),
    codigoOrdem: text("codigo_ordem").notNull(),
    situacao: text("situacao", { enum: SITUACOES }).notNull().default("em_uso"),
    referencia: text("referencia"),
    observacao: text("observacao"),
    atributos: jsonb("atributos").$type<Atributos>().notNull(),
    // Vai na etiqueta com QR Code. Não muda quando o código muda.
    qr: text("qr").notNull(),
    // A última impressão confirmada: quando, e o código escrito no papel.
    etiquetaImpressaEm: timestamp("etiqueta_impressa_em", {
      withTimezone: true,
    }),
    etiquetaCodigo: text("etiqueta_codigo"),
    manutencaoDesde: date("manutencao_desde"),
    manutencaoEmpresa: text("manutencao_empresa"),
    retiradoEm: date("retirado_em"),
    retiradoMotivo: text("retirado_motivo"),
    retiradoObservacao: text("retirado_observacao"),
    versao: integer("versao").notNull().default(1),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique("equipamento_org_id_uq").on(t.organizacaoId, t.id),
    // Retirados contam: a etiqueta antiga pode continuar na parede.
    unique("equipamento_codigo_uq").on(t.organizacaoId, t.codigoChave),
    unique("equipamento_qr_uq").on(t.qr),
    index("equipamento_tipo_idx").on(t.organizacaoId, t.tipo, t.codigoOrdem),
    index("equipamento_local_idx").on(
      t.organizacaoId,
      t.edificacaoId,
      t.localId,
    ),
    // O local é da mesma empresa e da mesma edificação: o banco garante.
    foreignKey({
      name: "equipamento_local_fk",
      columns: [t.organizacaoId, t.edificacaoId, t.localId],
      foreignColumns: [local.organizacaoId, local.edificacaoId, local.id],
    }),
    check(
      "equipamento_tipo_ck",
      sql`${t.tipo} IN ('extintor','hidrante','iluminacao','sinalizacao','alarme','rota')`,
    ),
    check(
      "equipamento_situacao_ck",
      sql`${t.situacao} IN ('em_uso','manutencao','retirado')`,
    ),
  ],
);

/** O prazo atual de cada tipo. Os anteriores ficam nos eventos. */
export const prazo = pgTable(
  "prazo",
  {
    organizacaoId: organizacaoId(),
    equipamentoId: uuid("equipamento_id").notNull(),
    tipo: text("tipo", { enum: PRAZOS }).notNull(),
    feitoEm: date("feito_em"),
    // Vazio: "sem data", nunca "em dia".
    venceEm: date("vence_em"),
    // Falso: o equipamento deixou de ter este prazo (saiu de CO₂, por exemplo).
    ativo: boolean("ativo").notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.equipamentoId, t.tipo] }),
    // Sem índice só por empresa e data: sem estatística, o Postgres o preferia
    // à chave e varria os prazos todos a cada equipamento. A chave basta.
    foreignKey({
      name: "prazo_equipamento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }).onDelete("cascade"),
  ],
);

/** O histórico que a ficha mostra. Só se acrescenta. */
export const equipamentoEvento = pgTable(
  "equipamento_evento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: organizacaoId(),
    equipamentoId: uuid("equipamento_id").notNull(),
    acao: text("acao").notNull(),
    dados: jsonb("dados").$type<Record<string, unknown>>(),
    atorUsuarioId: text("ator_usuario_id"),
    criadoEm: criadoEm(),
  },
  (t) => [
    index("equipamento_evento_idx").on(
      t.organizacaoId,
      t.equipamentoId,
      t.criadoEm,
    ),
    foreignKey({
      name: "equipamento_evento_fk",
      columns: [t.organizacaoId, t.equipamentoId],
      foreignColumns: [equipamento.organizacaoId, equipamento.id],
    }).onDelete("cascade"),
  ],
);

/** Repetir um cadastro por falha de rede não cria tudo de novo. */
export const envioDeEquipamentos = pgTable(
  "envio_de_equipamentos",
  {
    organizacaoId: organizacaoId(),
    chave: uuid("chave").notNull(),
    // O que foi pedido, por quem e para onde: só o mesmo pedido é repetição.
    acao: text("acao").notNull().default(""),
    atorUsuarioId: text("ator_usuario_id"),
    destinoId: uuid("destino_id"),
    // Resumo (HMAC) do pedido inteiro: diz se o reenvio é igual sem guardar
    // o que foi escrito.
    resumo: text("resumo").notNull().default(""),
    ids: jsonb("ids").$type<string[]>().notNull(),
    codigos: jsonb("codigos").$type<string[]>().notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [primaryKey({ columns: [t.organizacaoId, t.chave] })],
);
