import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// Tabelas de conta e sessão, no formato que o Better Auth espera.
// Não pertencem a nenhuma empresa: uma pessoa tem uma conta só, mesmo
// trabalhando em várias empresas.

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    // Quem entra só por CPF recebe um endereço interno, que nunca recebe e-mail.
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    // CPF, só os 11 dígitos. É o "nome de usuário" do login sem e-mail.
    username: text("username").unique(),
    // Como a pessoa se identifica: "email" (endereço dela, confirmado por link)
    // ou "cpf" (cadastrada pelo chefe, com endereço interno nunca confirmado).
    tipoConta: text("tipo_conta", { enum: ["email", "cpf"] })
      .notNull()
      .default("email"),
    // Senha provisória gerada para o chefe entregar: obriga a troca no primeiro acesso.
    trocarSenha: boolean("trocar_senha").notNull().default(false),
    // Passado este instante, a senha provisória não entra mais.
    senhaProvisoriaAte: timestamp("senha_provisoria_ate", {
      withTimezone: true,
    }),
    // Dono da plataforma. Só se liga por comando no servidor, nunca pela tela.
    superAdmin: boolean("super_admin").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Alvo da chave de `membro` (organizacoes/schema.ts): é ela que impede
    // conta da plataforma de ter vínculo com empresa. O `id` já é único
    // sozinho; este par existe só para a chave poder apontar para ele.
    unique("user_id_super_admin_uq").on(t.id, t.superAdmin),
    check("user_tipo_conta_ck", sql`${t.tipoConta} IN ('email', 'cpf')`),
    // Conta de CPF nunca tem e-mail confirmado: é o que a mantém fora de todo
    // envio e de toda recuperação por e-mail.
    check(
      "user_conta_cpf_ck",
      sql`${t.tipoConta} <> 'cpf' OR (${t.username} IS NOT NULL AND ${t.email} LIKE '%@interno.invalid' AND NOT ${t.emailVerified})`,
    ),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    // Hash da senha. Nunca a senha.
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// Tentativas de entrada, cadastro e troca de senha (ver limite.ts).
// A chave é um resumo (hash): o CPF e o e-mail não ficam gravados aqui.
export const tentativaEntrada = pgTable("tentativa_entrada", {
  chave: text("chave").primaryKey(),
  falhas: integer("falhas").notNull().default(0),
  // Tentativas reservadas cuja senha ainda está sendo conferida.
  emAndamento: integer("em_andamento").notNull().default(0),
  ultimaFalha: timestamp("ultima_falha", { withTimezone: true })
    .notNull()
    .defaultNow(),
  bloqueadoAte: timestamp("bloqueado_ate", { withTimezone: true }),
  // Começo da janela, nas contagens "tantas por período".
  janelaInicio: timestamp("janela_inicio", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Aparelhos em que a pessoa já entrou com a senha certa (ver aparelho.ts).
// Pertence ao usuário, não a uma empresa: por isso não tem organizacao_id.
export const aparelho = pgTable(
  "aparelho",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Só o resumo do token: quem ler o banco não consegue montar o cookie.
    tokenHash: text("token_hash").notNull().unique(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ultimoUso: timestamp("ultimo_uso", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("aparelho_usuario_idx").on(t.usuarioId)],
);

// Link de confirmação de e-mail: uso único, com validade. Só o resumo do
// token fica aqui; o token existe apenas no e-mail enviado.
export const confirmacaoEmail = pgTable(
  "confirmacao_email",
  {
    tokenHash: text("token_hash").primaryKey(),
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // O nome e a senha do cadastro que gerou o link; o reenvio copia os dois.
    // Vazios só em linha antiga.
    nome: text("nome"),
    hashSenha: text("hash_senha"),
    // Resumo da marca do navegador que fez o cadastro; o reenvio copia.
    cadastroHash: text("cadastro_hash"),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("confirmacao_email_usuario_idx").on(t.usuarioId)],
);

// Link de "esqueci a senha": uso único, 15 minutos, só o resumo do token.
export const redefinicaoSenha = pgTable(
  "redefinicao_senha",
  {
    tokenHash: text("token_hash").primaryKey(),
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("redefinicao_senha_usuario_idx").on(t.usuarioId)],
);
