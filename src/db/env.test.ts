import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

const PRODUCAO = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://brigada_app:senha-forte@db:5432/brigada",
  BETTER_AUTH_SECRET: "um-segredo-de-verdade-bem-comprido-123",
  BETTER_AUTH_URL: "https://controlebrigada.tech",
  RESEND_API_KEY: "re_chave_de_mentira",
  FOTOS_PASTA: "/var/dados/fotos",
};
const BANCO_DEV = "postgres://brigada_app:dev_app@db:5432/brigada";

async function subir(mudancas: Partial<typeof PRODUCAO> = {}) {
  vi.resetModules();
  for (const [nome, valor] of Object.entries({ ...PRODUCAO, ...mudancas })) {
    vi.stubEnv(nome, valor);
  }
  return import("@/env");
}

describe("env em produção", () => {
  it("o remetente padrão é do domínio do produto", async () => {
    const { env } = await subir({ EMAIL_REMETENTE: "" } as never);
    expect(env.EMAIL_REMETENTE).toContain("@controlebrigada.tech>");
  });

  it("fora de produção a chave do Resend é opcional", async () => {
    await expect(
      subir({ NODE_ENV: "development", RESEND_API_KEY: "" }),
    ).resolves.toBeDefined();
  });

  it("aceita valores próprios", async () => {
    await expect(subir()).resolves.toBeDefined();
  });

  it.each([
    [
      "BETTER_AUTH_SECRET",
      { BETTER_AUTH_SECRET: "troque-por-um-segredo-longo-e-aleatorio" },
    ],
    ["BETTER_AUTH_URL", { BETTER_AUTH_URL: "http://controlebrigada.tech" }],
    // Um nome que só parece local não vale.
    [
      "BETTER_AUTH_URL",
      { BETTER_AUTH_URL: "http://localhost.controlebrigada.tech" },
    ],
    ["DATABASE_URL", { DATABASE_URL: BANCO_DEV }],
    ["RESEND_API_KEY", { RESEND_API_KEY: "" }],
    ["FOTOS_PASTA", { FOTOS_PASTA: "" }],
    ["FOTOS_PASTA", { FOTOS_PASTA: "../fotos" }],
    ["FOTOS_PASTA", { FOTOS_PASTA: path.resolve("fotos") }],
    ["FOTOS_PASTA", { FOTOS_PASTA: path.resolve("public/fotos") }],
    // Um nome que começa com dois pontos continua dentro.
    ["FOTOS_PASTA", { FOTOS_PASTA: path.resolve("..fotos") }],
  ])("recusa %s de desenvolvimento", async (nome, mudancas) => {
    await expect(subir(mudancas)).rejects.toThrow(
      `Variáveis de ambiente inválidas ou ausentes: ${nome}`,
    );
  });

  it("em desenvolvimento, recusa public também com nome começado em '..'", async () => {
    await expect(
      subir({ NODE_ENV: "development", FOTOS_PASTA: "public/..fotos" }),
    ).rejects.toThrow("FOTOS_PASTA");
  });

  it("em localhost, aceita http e o banco de desenvolvimento", async () => {
    await expect(
      subir({
        BETTER_AUTH_URL: "http://localhost:3000",
        DATABASE_URL: BANCO_DEV,
      }),
    ).resolves.toBeDefined();
  });
});
