import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// Registro do que foi feito, por quem e onde. Só recebe inserções: o
// usuário de banco da aplicação não tem permissão de alterar nem apagar.
export const auditoria = pgTable(
  "auditoria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Vazio em ações da plataforma, fora de qualquer empresa.
    organizacaoId: uuid("organizacao_id"),
    atorUsuarioId: text("ator_usuario_id"),
    // Por exemplo "empresa.criada", "cargo.atribuido".
    acao: text("acao").notNull(),
    alvoTipo: text("alvo_tipo"),
    alvoId: text("alvo_id"),
    // Detalhes da ação. Nunca senha, CPF ou token.
    dados: jsonb("dados"),
    ip: text("ip"),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Quem GRAVOU a linha, visto pelo banco: o papel da conexão, e se ele
    // tinha os poderes do dono do banco. Quem preenche é um gatilho (0036),
    // por cima do que vier: a aplicação não escolhe. Vazio nas linhas de
    // antes do gatilho. Serve à trilha da plataforma, que a aplicação
    // consegue gravar: sem isto, uma linha forjada era igual à do comando.
    gravadoPor: text("gravado_por"),
    gravadoPeloDono: boolean("gravado_pelo_dono"),
  },
  (t) => [
    // A tela lê por posição (data e id), e filtra por autor ou pelo alvo.
    index("auditoria_org_data_idx").on(t.organizacaoId, t.criadoEm, t.id),
    index("auditoria_org_autor_idx").on(
      t.organizacaoId,
      t.atorUsuarioId,
      t.criadoEm,
      t.id,
    ),
    index("auditoria_org_alvo_idx").on(t.organizacaoId, t.alvoId, t.criadoEm),
  ],
);
