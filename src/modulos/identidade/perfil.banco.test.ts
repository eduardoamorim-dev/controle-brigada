import "@/db/teste/ambiente";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import { cpfAleatorio, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { trocarSenha, trocarSenhaNoPerfil } from "./acoes";
import { auth } from "./auth";
import { emailInterno } from "./conta-cpf";
import { perfilDe } from "./perfil";
import { aparelho, session, user } from "./schema";

vi.mock("server-only", () => ({}));

// O navegador de mentira: o IP, o cookie de sessão e os cookies gravados.
const navegador = vi.hoisted(() => ({
  ip: "",
  sessao: "",
  cookies: new Map<string, string>(),
}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "cf-connecting-ip": navegador.ip,
      origin: "http://localhost:3000",
      cookie: navegador.sessao,
    }),
  cookies: async () => ({
    get: (nome: string) => {
      const value = navegador.cookies.get(nome);
      return value === undefined ? undefined : { name: nome, value };
    },
    set: (nome: string, valor: string) => {
      navegador.cookies.set(nome, valor);
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`redirect:${destino}`);
  },
}));

// Sem limpar no fim: o banco da rodada é apagado inteiro.
const SENHA = "uma-senha-bem-longa";
const NOVA = "outra-senha-bem-longa";

beforeEach(() => {
  navegador.cookies = new Map();
  navegador.ip = ipAleatorio();
  navegador.sessao = "";
});

async function criarPessoa() {
  const email = emailAleatorio();
  const { id } = await criarContaConfirmada(email, SENHA);
  return { id, email };
}

/** Abre uma sessão de verdade e devolve o cookie e o id dela. */
async function abrirSessao(email: string, senha = SENHA) {
  const entrada = await auth.api.signInEmail({
    body: { email, password: senha },
    returnHeaders: true,
  });
  const cookie = entrada.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const dados = await auth.api.getSession({
    headers: new Headers({ cookie }),
  });
  if (!dados) throw new Error("sem sessão");
  return { cookie, id: dados.session.id };
}

const pedido = (atual: string, nova = NOVA) => {
  const f = new FormData();
  f.set("atual", atual);
  f.set("nova", nova);
  return f;
};

type Troca = typeof trocarSenha;
const resposta = async (acao: Troca, atual: string) => {
  try {
    const r = await acao({}, pedido(atual));
    return r.erro ?? r.campos?.atual ?? "";
  } catch (erro) {
    return (erro as Error).message;
  }
};

describe("trocar a senha pelo perfil", () => {
  it("volta ao perfil, derruba a outra sessão e esquece os aparelhos", async () => {
    const pessoa = await criarPessoa();
    const outra = await abrirSessao(pessoa.email);
    const esta = await abrirSessao(pessoa.email);
    navegador.sessao = esta.cookie;
    // Um aparelho antigo, de outro lugar.
    await db.insert(aparelho).values({
      usuarioId: pessoa.id,
      tokenHash: `antigo-${pessoa.id}`,
    });

    expect(await resposta(trocarSenhaNoPerfil, SENHA)).toBe(
      "redirect:/perfil?aviso=senha-alterada",
    );
    const sessoes = await db
      .select({ id: session.id })
      .from(session)
      .where(eq(session.userId, pessoa.id));
    expect(sessoes).toHaveLength(1);
    expect(sessoes.map((s) => s.id)).not.toContain(outra.id);
    expect(sessoes.map((s) => s.id)).not.toContain(esta.id);
    const aparelhos = await db
      .select({ hash: aparelho.tokenHash })
      .from(aparelho)
      .where(eq(aparelho.usuarioId, pessoa.id));
    expect(aparelhos.map((a) => a.hash)).not.toContain(`antigo-${pessoa.id}`);
    expect(aparelhos.length).toBeLessThanOrEqual(1);
    // A senha antiga não entra mais; a nova, sim.
    await expect(abrirSessao(pessoa.email)).rejects.toThrow();
    await abrirSessao(pessoa.email, NOVA);
  }, 60_000);

  it("sem sessão, vai para a entrada; senha atual errada não troca", async () => {
    const pessoa = await criarPessoa();
    expect(await resposta(trocarSenhaNoPerfil, SENHA)).toBe("redirect:/entrar");
    navegador.sessao = (await abrirSessao(pessoa.email)).cookie;
    expect(await resposta(trocarSenhaNoPerfil, "senha-errada-123")).toBe(
      "Senha atual incorreta.",
    );
    // A mesma senha: no perfil, a frase não fala em provisória.
    const igual = (acao: Troca) => acao({}, pedido(SENHA, SENHA));
    expect((await igual(trocarSenhaNoPerfil)).campos).toEqual({
      nova: "A senha nova precisa ser diferente da atual.",
    });
    expect((await igual(trocarSenha)).campos).toEqual({
      nova: "A senha nova precisa ser diferente da provisória.",
    });
    await abrirSessao(pessoa.email);
  }, 60_000);

  it("as tentativas erradas somam entre as duas ações", async () => {
    /** Quantas erradas cabem antes do bloqueio, alternando as ações dadas. */
    const ateBloquear = async (acoes: Troca[]) => {
      const pessoa = await criarPessoa();
      navegador.sessao = (await abrirSessao(pessoa.email)).cookie;
      for (let i = 0; i < 40; i++) {
        const r = await resposta(acoes[i % acoes.length], "senha-errada-123");
        if (r.startsWith("Muitas tentativas")) return i;
        expect(r).toBe("Senha atual incorreta.");
      }
      throw new Error("nunca bloqueou");
    };
    const sozinha = await ateBloquear([trocarSenha]);
    expect(sozinha).toBeGreaterThan(0);
    expect(await ateBloquear([trocarSenhaNoPerfil])).toBe(sozinha);
    expect(await ateBloquear([trocarSenha, trocarSenhaNoPerfil])).toBe(sozinha);
  }, 120_000);
});

describe("meu perfil", () => {
  it("conta com e-mail, numa empresa: nome da empresa, cargo e matrícula", async () => {
    const pessoa = await criarPessoa();
    expect(await perfilDe(pessoa.id)).toMatchObject({
      entrada: { tipo: "email", email: pessoa.email },
      empresa: null,
    });
    await criarOrganizacao({
      usuarioId: pessoa.id,
      nomeDaEmpresa: "Empresa do Perfil",
      nomeDaUnidade: "Matriz",
      ip: ipAleatorio(),
    });
    const contexto = await carregarContextoDaEmpresa(pessoa.id);
    if (!contexto) throw new Error("sem contexto");
    await comContexto(contexto.ator, (tx) =>
      tx
        .update(membro)
        .set({ nome: "Maria da Empresa", matricula: "M-77" })
        .where(eq(membro.id, contexto.ator.membroId)),
    );
    const perfil = await perfilDe(pessoa.id);
    expect(perfil).toMatchObject({
      nome: "Maria da Empresa",
      empresa: { nome: "Empresa do Perfil", matricula: "M-77" },
    });
    expect(perfil?.empresa?.cargos).toHaveLength(1);
    expect(perfil?.empresa?.cargos[0].lugar).toBeNull();
  }, 60_000);

  it("conta de CPF: só o final do CPF, e nunca o endereço interno", async () => {
    const pessoa = await criarPessoa();
    const cpf = cpfAleatorio();
    const interno = emailInterno();
    await db
      .update(user)
      .set({
        tipoConta: "cpf",
        username: cpf,
        email: interno,
        emailVerified: false,
      })
      .where(eq(user.id, pessoa.id));
    const perfil = await perfilDe(pessoa.id);
    expect(perfil?.entrada).toEqual({
      tipo: "cpf",
      cpf: `***.***.***-${cpf.slice(9)}`,
    });
    const tudo = JSON.stringify(perfil);
    expect(tudo).not.toContain(interno);
    expect(tudo).not.toContain("interno.invalid");
    expect(tudo).not.toContain(cpf);
    expect(tudo).not.toContain(cpf.slice(0, 9));
    expect(await perfilDe("ninguem")).toBeNull();
  });
});
