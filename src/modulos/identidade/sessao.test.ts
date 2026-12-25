import { beforeEach, describe, expect, it, vi } from "vitest";

// A sessão é a porta de tudo o que a área logada lê. O Next roda cada página
// uma segunda vez, em pré-renderização, e nessa passada `io()` nunca se
// resolve. Este teste falha se alguém tirar a linha ou puser uma ida ao banco
// antes dela.

const passos = vi.hoisted(() => ({
  ordem: [] as string[],
  // Como o Next se comporta: resolve no pedido de verdade, trava na outra.
  liberar: null as null | (() => void),
  travado: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  io: () => {
    passos.ordem.push("io");
    if (!passos.travado) return Promise.resolve();
    return new Promise<void>((resolver) => {
      passos.liberar = resolver;
    });
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => {
    passos.ordem.push("headers");
    return new Headers();
  },
  cookies: async () => {
    passos.ordem.push("cookies");
    return { get: () => undefined };
  },
}));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirecionou");
  },
}));
// Fora do React do servidor, `cache` não guarda nada: cada chamada roda.
vi.mock("react", () => ({ cache: <T>(f: T) => f }));
vi.mock("@/env", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("@/db/cliente", () => ({
  db: {
    delete: () => {
      passos.ordem.push("banco");
      return { where: async () => {} };
    },
  },
}));
vi.mock("@/modulos/organizacoes/servico", () => ({
  acessoAEmpresa: async () => {
    passos.ordem.push("banco");
    return { situacao: "sem_empresa" };
  },
}));
vi.mock("./aparelho", () => ({
  lerTokens: () => [],
  renovarUsoDoAparelho: async () => {
    passos.ordem.push("banco");
  },
}));
vi.mock("./cookie-do-aparelho", () => ({
  cookieDoAparelho: () => ({ nome: "aparelho" }),
}));
vi.mock("./schema", () => ({ session: { id: "id" } }));
vi.mock("./auth", () => ({
  auth: {
    api: {
      getSession: async () => {
        passos.ordem.push("banco");
        return {
          user: { id: "u1", emailVerified: true, name: "Fulana" },
          session: { id: "s1", createdAt: new Date() },
        };
      },
    },
  },
}));

import { obterSessao } from "./sessao";

const umInstante = () => new Promise((r) => setTimeout(r, 20));

describe("a sessão não é lida na pré-renderização", () => {
  beforeEach(() => {
    passos.ordem = [];
    passos.liberar = null;
    passos.travado = false;
  });

  it("no pedido de verdade: io() primeiro, o banco depois", async () => {
    const sessao = await obterSessao();
    expect(sessao?.user.id).toBe("u1");
    expect(passos.ordem[0]).toBe("io");
    expect(passos.ordem.filter((p) => p === "banco").length).toBeGreaterThan(0);
  });

  it("enquanto io() não se resolve, nada vai ao banco nem lê cabeçalho", async () => {
    passos.travado = true;
    const pendente = obterSessao();
    await umInstante();
    // É o estado da passada invisível, para sempre.
    expect(passos.ordem).toEqual(["io"]);
    // Liberado, segue normalmente: a linha só segura, não muda o resultado.
    passos.liberar?.();
    expect((await pendente)?.user.id).toBe("u1");
    expect(passos.ordem).toContain("banco");
  });
});
