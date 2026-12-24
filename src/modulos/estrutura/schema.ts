import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { edificacao, organizacao } from "@/modulos/organizacoes/schema";

// O lugar dentro de uma edificação: pavimento, setor, área. É uma árvore, e é
// onde os equipamentos vão ficar. Unidade e edificação continuam em
// organizacoes/schema.ts, porque as permissões apontam para elas.
//
// Isolamento por empresa, limite de profundidade e proibição de ciclo estão na
// migração 0016.

export const TIPOS_DE_LOCAL = ["pavimento", "setor", "area"] as const;

export const local = pgTable(
  "local",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizacaoId: uuid("organizacao_id")
      .notNull()
      .references(() => organizacao.id, { onDelete: "cascade" }),
    edificacaoId: uuid("edificacao_id").notNull(),
    // Vazio: está direto na edificação.
    paiId: uuid("pai_id"),
    nome: text("nome").notNull(),
    tipo: text("tipo", { enum: TIPOS_DE_LOCAL }).notNull(),
    ordem: integer("ordem").notNull().default(0),
    // Arquivado some da árvore com tudo o que está dentro. Nada se apaga.
    arquivadoEm: timestamp("arquivado_em", { withTimezone: true }),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("local_edificacao_idx").on(t.organizacaoId, t.edificacaoId),
    // Quem desce a árvore procura pelo pai. Sem isto, com a estatística do
    // Postgres velha, a contagem de uma empresa grande levava segundos.
    index("local_pai_idx").on(t.paiId),
    unique("local_org_edificacao_id_uq").on(
      t.organizacaoId,
      t.edificacaoId,
      t.id,
    ),
    foreignKey({
      name: "local_edificacao_fk",
      columns: [t.organizacaoId, t.edificacaoId],
      foreignColumns: [edificacao.organizacaoId, edificacao.id],
    }).onDelete("cascade"),
    // O pai é da mesma empresa e da mesma edificação: o banco garante.
    foreignKey({
      name: "local_pai_fk",
      columns: [t.organizacaoId, t.edificacaoId, t.paiId],
      foreignColumns: [t.organizacaoId, t.edificacaoId, t.id],
    }).onDelete("cascade"),
    check("local_tipo_ck", sql`${t.tipo} IN ('pavimento', 'setor', 'area')`),
    check("local_pai_ck", sql`${t.paiId} <> ${t.id}`),
  ],
);
