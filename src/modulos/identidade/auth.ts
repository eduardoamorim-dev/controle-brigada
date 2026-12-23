import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins/username";
import { db } from "@/db/cliente";
import { env } from "@/env";
import { cpfValido } from "./cpf";
import * as schema from "./schema";

export const TAMANHO_MINIMO_DA_SENHA = 10;

// Contas e sessões. O Better Auth guarda tudo no nosso banco.
//
// De propósito, não existe rota /api/auth: toda entrada passa pelas ações
// do servidor em ./acoes.ts, que aplicam o limite de tentativas. Assim não
// há um segundo caminho de login para alguém atacar por fora.
export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg", schema }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: TAMANHO_MINIMO_DA_SENHA,
    maxPasswordLength: 128,
    // A conta já sai logada do cadastro; a confirmação de e-mail entra
    // junto com o envio de e-mails (Resend).
    autoSignIn: true,
  },

  user: {
    additionalFields: {
      // input: false = não pode ser definido por quem está se cadastrando.
      trocarSenha: { type: "boolean", defaultValue: false, input: false },
      superAdmin: { type: "boolean", defaultValue: false, input: false },
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 dias sem uso encerram a sessão
    updateAge: 60 * 60 * 24, // renova a validade no máximo uma vez por dia
  },

  advanced: {
    cookiePrefix: "brigada",
    useSecureCookies: env.NODE_ENV === "production",
    ipAddress: {
      // Em produção o servidor só é alcançável pelo túnel da Cloudflare,
      // então este cabeçalho é confiável. Ver identidade/ip.ts.
      ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
    },
  },

  plugins: [
    // O "nome de usuário" é o CPF, só com os 11 dígitos.
    username({
      minUsernameLength: 11,
      maxUsernameLength: 11,
      usernameValidator: (valor) => cpfValido(valor),
      displayUsername: false,
    }),
    // Precisa ser o último: grava os cookies de sessão nas ações do servidor.
    nextCookies(),
  ],
});

export type Sessao = typeof auth.$Infer.Session;
