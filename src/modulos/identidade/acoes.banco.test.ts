import "@/db/teste/ambiente";
import { APIError } from "better-auth/api";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { membro } from "@/modulos/organizacoes/schema";
import { criarConta, criarEmpresa, entrar, trocarSenha } from "./acoes";
import { auth, TAMANHO_MAXIMO_DA_SENHA } from "./auth";
import {
  contadorDaConta,
  contadorDaTrocaDeSenha,
  contadorDoCadastro,
  contadorDoIp,
  REGRAS,
} from "./limite";
import { tentativaEntrada, user } from "./schema";

vi.mock("server-only", () => ({}));

// A requisição de mentira: cada teste escolhe o IP e o cookie.
const requisicao = vi.hoisted(() => ({ ip: "", cookie: "" }));
vi.mock("next/headers", () => ({
  // Sem aparelho conhecido nestes testes (ver aparelho.banco.test.ts).
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () =>
    new Headers({
      "cf-connecting-ip": requisicao.ip,
      origin: "http://localhost:3000",
      ...(requisicao.cookie ? { cookie: requisicao.cookie } : {}),
    }),
}));
// Como no Next, redirect() interrompe a ação lançando.
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`redirect:${destino}`);
  },
}));

const usuarios: string[] = [];
const SENHA = "uma-senha-bem-longa";

// O que os testes usaram, para apagar as contagens deles no fim.
const ips: string[] = [];
const logins: string[] = [];
const sessoes: string[] = [];
function novoCpf(): string {
  const cpf = cpfAleatorio();
  logins.push(cpf);
  return cpf;
}

beforeEach(() => {
  requisicao.ip = ipAleatorio();
  ips.push(requisicao.ip);
  requisicao.cookie = "";
  vi.restoreAllMocks();
});

afterAll(async () => {
  const chaves = [
    ...ips.flatMap((ip) => [contadorDoIp(ip), contadorDoCadastro(ip)]),
    ...logins.map(contadorDaConta),
    ...sessoes.map(contadorDaTrocaDeSenha),
  ].map((c) => c.chave);
  await db
    .delete(tentativaEntrada)
    .where(inArray(tentativaEntrada.chave, chaves));
  await apagarUsuarios(usuarios);
});

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
  return f;
}

async function sessaoDe(cookie: string): Promise<string> {
  const dados = await auth.api.getSession({
    headers: new Headers({ cookie }),
  });
  if (!dados) throw new Error("sem sessão");
  sessoes.push(dados.session.id);
  return dados.session.id;
}

async function criarPessoa() {
  const email = emailAleatorio();
  logins.push(email);
  const { id, cookie } = await criarContaConfirmada(email, SENHA);
  usuarios.push(id);
  return { id, email, cookie, sessaoId: await sessaoDe(cookie) };
}

const demora = () => new Promise((ok) => setTimeout(ok, 80));
const recusa = async (): Promise<never> => {
  await demora();
  throw APIError.from("UNAUTHORIZED", {
    code: "INVALID_USERNAME_OR_PASSWORD",
    message: "recusado",
  });
};

describe("limite de tentativas", () => {
  it("rajada paralela na mesma conta: só 5 chegam à senha", async () => {
    const senha = vi
      .spyOn(auth.api, "signInUsername")
      .mockImplementation(recusa as never);
    const identificador = novoCpf();
    const respostas = await Promise.all(
      Array.from({ length: 30 }, () =>
        entrar({}, formulario({ identificador, senha: "errada" })),
      ),
    );
    expect(senha).toHaveBeenCalledTimes(5);
    expect(
      respostas.filter((r) => r.erro?.startsWith("Muitas tentativas")),
    ).toHaveLength(25);
  });

  it("rajada paralela do mesmo IP em contas diferentes: só o limite", async () => {
    const senha = vi
      .spyOn(auth.api, "signInUsername")
      .mockImplementation(recusa as never);
    await Promise.all(
      Array.from({ length: REGRAS.ip.limite + 30 }, () =>
        entrar({}, formulario({ identificador: novoCpf(), senha: "errada" })),
      ),
    );
    expect(senha).toHaveBeenCalledTimes(REGRAS.ip.limite);
  }, 60_000);

  // Sem simulação: confere os códigos que a biblioteca devolve de verdade.
  it("senha errada de verdade conta, por e-mail e por CPF", async () => {
    const { id, email } = await criarPessoa();
    const cpf = novoCpf();
    await db.update(user).set({ username: cpf }).where(eq(user.id, id));
    for (const identificador of [email, cpf]) {
      const errar = () =>
        entrar({}, formulario({ identificador, senha: "senha-errada-longa" }));
      for (let i = 0; i < 5; i++) {
        expect((await errar()).erro).toMatch(
          /^E-mail, CPF ou senha incorretos/,
        );
      }
      expect((await errar()).erro).toMatch(/^Muitas tentativas/);
    }
  }, 60_000);

  it("troca de senha de verdade: a errada é recusada, a certa troca", async () => {
    const pessoa = await criarPessoa();
    requisicao.cookie = pessoa.cookie;
    await db
      .update(user)
      .set({ trocarSenha: true })
      .where(eq(user.id, pessoa.id));
    const trocar = (atual: string) =>
      trocarSenha({}, formulario({ atual, nova: "outra-senha-bem-longa" }));

    expect((await trocar("senha-errada-longa")).campos?.atual).toBe(
      "Senha atual incorreta.",
    );
    await expect(trocar(SENHA)).rejects.toThrow("redirect:/painel");
    const [depois] = await db.select().from(user).where(eq(user.id, pessoa.id));
    expect(depois.trocarSenha).toBe(false);
  }, 60_000);

  it("entrada certa não consome o limite do IP", async () => {
    const { email } = await criarPessoa();
    for (let i = 0; i < 25; i++) {
      await expect(
        entrar({}, formulario({ identificador: email, senha: SENHA })),
      ).rejects.toThrow("redirect:/painel");
    }
  }, 60_000);

  it("troca de turno: 30 pessoas entram juntas pelo mesmo IP", async () => {
    const pessoas = [];
    for (let i = 0; i < 30; i++) pessoas.push(await criarPessoa());
    const respostas = await Promise.all(
      pessoas.map(({ email }) =>
        entrar({}, formulario({ identificador: email, senha: SENHA })).then(
          (r) => r.erro,
          (e: Error) => e.message,
        ),
      ),
    );
    expect(respostas).toEqual(Array(30).fill("redirect:/painel"));
  }, 120_000);

  it("falha interna não conta nem vira senha incorreta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const senha = vi
      .spyOn(auth.api, "signInUsername")
      .mockImplementation((async () => {
        throw APIError.from("UNAUTHORIZED", {
          code: "FAILED_TO_CREATE_SESSION",
          message: "falhou",
        });
      }) as never);
    const identificador = novoCpf();
    for (let i = 0; i < 8; i++) {
      const r = await entrar(
        {},
        formulario({ identificador, senha: "qualquer" }),
      );
      expect(r.erro).toBe("Não foi possível entrar agora. Tente de novo.");
    }
    expect(senha).toHaveBeenCalledTimes(8);
  });

  it("cadastro em paralelo: só 5 por IP", async () => {
    const cadastro = vi
      .spyOn(auth.api, "signUpEmail")
      .mockImplementation(recusa as never);
    await Promise.all(
      Array.from({ length: 20 }, () =>
        criarConta(
          {},
          formulario({
            nome: "Teste",
            email: emailAleatorio(),
            senha: SENHA,
          }),
        ).catch(() => {}),
      ),
    );
    expect(cadastro).toHaveBeenCalledTimes(5);
  });

  it("troca de senha em paralelo: só 5 por usuário", async () => {
    requisicao.cookie = (await criarPessoa()).cookie;
    const { password } = await auth.$context;
    const troca = vi.spyOn(password, "verify").mockImplementation(async () => {
      await demora();
      return false;
    });
    await Promise.all(
      Array.from({ length: 20 }, () =>
        trocarSenha(
          {},
          formulario({ atual: "errada", nova: "outra-senha-longa" }),
        ),
      ),
    );
    expect(troca).toHaveBeenCalledTimes(5);
  });
});

describe("troca de senha e senha longa", () => {
  const LONGA = "x".repeat(TAMANHO_MAXIMO_DA_SENHA + 1);
  const trocar = (atual: string) =>
    trocarSenha({}, formulario({ atual, nova: "outra-senha-bem-longa" }));

  it("cada sessão tem o próprio contador", async () => {
    const pessoa = await criarPessoa();
    const outra = await auth.api.signInEmail({
      body: { email: pessoa.email, password: SENHA },
      returnHeaders: true,
    });
    const segundoCookie = outra.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    expect(await sessaoDe(segundoCookie)).not.toBe(pessoa.sessaoId);

    requisicao.cookie = pessoa.cookie;
    for (let i = 0; i < 5; i++) await trocar("senha-errada-longa");
    expect((await trocar(SENHA)).erro).toMatch(/^Muitas tentativas/);

    requisicao.cookie = segundoCookie;
    await expect(trocar(SENHA)).rejects.toThrow("redirect:/painel");
  }, 60_000);

  it("senha longa demais na entrada conta e não chega à biblioteca", async () => {
    const porEmail = vi.spyOn(auth.api, "signInEmail");
    const erro = vi.spyOn(console, "error");
    const identificador = emailAleatorio();
    logins.push(identificador);
    const tentar = () =>
      entrar({}, formulario({ identificador, senha: LONGA }));
    for (let i = 0; i < 5; i++) {
      expect((await tentar()).erro).toMatch(/^E-mail, CPF ou senha incorretos/);
    }
    expect((await tentar()).erro).toMatch(/^Muitas tentativas/);
    expect(porEmail).not.toHaveBeenCalled();
    expect(erro).not.toHaveBeenCalled();
  });

  it("senha atual longa demais conta e não chega a ser conferida", async () => {
    requisicao.cookie = (await criarPessoa()).cookie;
    const { password } = await auth.$context;
    const troca = vi.spyOn(password, "verify");
    const erro = vi.spyOn(console, "error");
    for (let i = 0; i < 5; i++) {
      expect((await trocar(LONGA)).campos?.atual).toBe(
        "Senha atual incorreta.",
      );
    }
    expect((await trocar(LONGA)).erro).toMatch(/^Muitas tentativas/);
    expect(troca).not.toHaveBeenCalled();
    expect(erro).not.toHaveBeenCalled();
  });
});

describe("criarEmpresa", () => {
  const empresa = () =>
    formulario({ empresa: "Empresa de teste", unidade: "Matriz" });

  it("envios simultâneos criam uma empresa só", async () => {
    const pessoa = await criarPessoa();
    requisicao.cookie = pessoa.cookie;
    await Promise.all(
      Array.from({ length: 6 }, () =>
        expect(criarEmpresa({}, empresa())).rejects.toThrow("redirect:/painel"),
      ),
    );
    const vinculos = await comContexto({ usuarioId: pessoa.id }, (tx) =>
      tx.select().from(membro).where(eq(membro.usuarioId, pessoa.id)),
    );
    expect(vinculos).toHaveLength(1);
  });

  it("cobra a troca da senha provisória", async () => {
    const pessoa = await criarPessoa();
    requisicao.cookie = pessoa.cookie;
    await db
      .update(user)
      .set({ trocarSenha: true })
      .where(eq(user.id, pessoa.id));
    await expect(criarEmpresa({}, empresa())).rejects.toThrow(
      "redirect:/trocar-senha",
    );
  });
});
