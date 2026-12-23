import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { entrar } from "@/modulos/identidade/acoes";
import { auth } from "@/modulos/identidade/auth";
import { contadorDaConta, contadorDoIp } from "@/modulos/identidade/limite";
import { tentativaEntrada, user } from "@/modulos/identidade/schema";
import { comContexto, db } from "./cliente";

vi.mock("server-only", () => ({}));
const requisicao = vi.hoisted(() => ({ ip: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "cf-connecting-ip": requisicao.ip }),
}));

const usuarios: string[] = [];
const chaves: string[] = [];
let saida: string[] = [];

beforeEach(() => {
  vi.restoreAllMocks();
  saida = [];
  requisicao.ip = ipAleatorio();
  for (const nivel of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, nivel).mockImplementation((...args) => {
      saida.push(args.map((a) => inspect(a, { depth: null })).join(" "));
    });
  }
});

afterAll(async () => {
  vi.restoreAllMocks();
  for (const chave of chaves) {
    await db.delete(tentativaEntrada).where(eq(tentativaEntrada.chave, chave));
  }
  await apagarUsuarios(usuarios);
});

/** Tudo o que apareceria se o erro fosse impresso, mais o que já foi. */
async function tudoQueSai(operacao: () => Promise<unknown>): Promise<string> {
  const erro = await operacao().then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(erro).toBeDefined();
  return `${inspect(erro, { depth: null })}\n${saida.join("\n")}`;
}

function novaPessoa(cpf: string) {
  const id = randomUUID();
  usuarios.push(id);
  return { id, name: "x", email: emailAleatorio(), username: cpf };
}

/**
 * Só as consultas à tabela de contas falham, com o erro que o pg daria: o
 * valor procurado aparece na mensagem e no detalhe.
 */
function quebrarBuscaDeConta(cpf: string) {
  const original = db.$client.query.bind(db.$client);
  return vi.spyOn(db.$client, "query").mockImplementation(((
    consulta: { text?: string },
    parametros: unknown[],
  ) => {
    if (consulta.text?.includes('from "user"')) {
      return Promise.reject(
        Object.assign(new Error(`falhou ${cpf}`), {
          code: "XX000",
          detail: `Key (username)=(${cpf})`,
        }),
      );
    }
    return original(consulta as never, parametros as never);
  }) as never);
}

/** A consulta que falhou levava mesmo o CPF como parâmetro. */
function levouOCpf(
  espiao: ReturnType<typeof quebrarBuscaDeConta>,
  cpf: string,
): boolean {
  return espiao.mock.calls.some((chamada) =>
    JSON.stringify(chamada).includes(cpf),
  );
}

describe("CPF fora dos erros e do log", () => {
  it("violação de unicidade em consulta direta", async () => {
    const cpf = cpfAleatorio();
    await db.insert(user).values(novaPessoa(cpf));
    const texto = await tudoQueSai(async () =>
      db.insert(user).values(novaPessoa(cpf)),
    );
    expect(texto).toContain("23505");
    expect(texto).not.toContain(cpf);
  });

  it("violação de unicidade dentro de comContexto", async () => {
    const cpf = cpfAleatorio();
    await db.insert(user).values(novaPessoa(cpf));
    const texto = await tudoQueSai(() =>
      comContexto({ usuarioId: "x" }, (tx) =>
        tx.insert(user).values(novaPessoa(cpf)),
      ),
    );
    expect(texto).toContain("23505");
    expect(texto).not.toContain(cpf);
  });

  it("falha na busca de conta feita pelo Better Auth", async () => {
    const cpf = cpfAleatorio();
    const espiao = quebrarBuscaDeConta(cpf);
    const texto = await tudoQueSai(() =>
      auth.api.signInUsername({
        body: { username: cpf, password: "senha-qualquer-longa" },
      }),
    );
    expect(levouOCpf(espiao, cpf)).toBe(true);
    expect(texto).not.toContain(cpf);
  });

  it("falha na busca de conta durante entrar()", async () => {
    const cpf = cpfAleatorio();
    chaves.push(contadorDaConta(cpf).chave, contadorDoIp(requisicao.ip).chave);
    const formulario = new FormData();
    formulario.set("identificador", cpf);
    formulario.set("senha", "senha-qualquer-longa");
    const espiao = quebrarBuscaDeConta(cpf);
    const texto = await tudoQueSai(() => entrar({}, formulario));
    expect(levouOCpf(espiao, cpf)).toBe(true);
    expect(texto).not.toContain(cpf);
  });
});
