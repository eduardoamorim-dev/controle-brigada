import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins/username";
import { db } from "@/db/cliente";
import { env } from "@/env";
import { PREFIXO_DOS_COOKIES } from "./cookie-de-sessao";
import { cpfValido } from "./cpf";
import { registrarLog } from "./log-de-autenticacao";
import { PRAZOS_DA_SESSAO } from "./prazo-da-sessao";
import {
  TAMANHO_MAXIMO_DA_SENHA,
  TAMANHO_MINIMO_DA_SENHA,
} from "./regra-da-senha";
import * as schema from "./schema";
import { sessaoSemSenha } from "./sessao-sem-senha";

// Contas e sessões. O Better Auth guarda tudo no nosso banco.
//
// De propósito, não existe rota /api/auth: toda entrada passa pelas ações
// do servidor em ./acoes.ts, que aplicam o limite de tentativas. Assim não
// há um segundo caminho de login para alguém atacar por fora.
export { TAMANHO_MAXIMO_DA_SENHA, TAMANHO_MINIMO_DA_SENHA };

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg", schema }),

  // A mensagem e os objetos que a biblioteca manda para o log podem carregar
  // CPF, token ou hash. Registramos só o tipo e o código.
  logger: { log: registrarLog },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: TAMANHO_MINIMO_DA_SENHA,
    maxPasswordLength: TAMANHO_MAXIMO_DA_SENHA,
    // Ninguém entra antes de confirmar o e-mail, e o cadastro não abre sessão.
    // O link não é o da biblioteca (um JWT que vale várias vezes): é o nosso,
    // de uso único, em confirmacao.ts.
    // PENDÊNCIA: conta só com CPF (brigadista sem e-mail) usaria um endereço
    // interno, que ninguém consegue confirmar, e não entraria. Decidir antes do
    // cadastro de brigadistas. Não marque endereço interno como confirmado sem
    // essa decisão. trocarSenha e redefinicao.ts também contam com isso: endereço
    // interno nunca é confirmado, e por isso não recebe aviso nem link.
    // PENDÊNCIA, junto da de cima e antes do cadastro de brigadistas: o tipo da
    // conta (e-mail ou CPF) precisa de coluna própria com CHECK. Hoje ele é
    // deduzido de username + emailVerified (redefinicao.ts).
    requireEmailVerification: true,
    autoSignIn: false,
  },

  user: {
    additionalFields: {
      // input: false = não pode ser definido por quem está se cadastrando.
      trocarSenha: { type: "boolean", defaultValue: false, input: false },
      superAdmin: { type: "boolean", defaultValue: false, input: false },
    },
  },

  session: {
    // Sete dias contados da entrada, com ou sem uso: a biblioteca não empurra
    // a validade para frente. O super admin tem prazo menor (sessao.ts).
    expiresIn: PRAZOS_DA_SESSAO.comumS,
    disableSessionRefresh: true,
  },

  advanced: {
    cookiePrefix: PREFIXO_DOS_COOKIES,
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
    sessaoSemSenha(),
    // Precisa ser o último: grava os cookies de sessão nas ações do servidor.
    nextCookies(),
  ],
});

export type Sessao = typeof auth.$Infer.Session;
