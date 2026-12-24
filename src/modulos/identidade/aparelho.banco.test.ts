import "@/db/teste/ambiente";
import { randomBytes } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { entrar, trocarSenha } from "./acoes";
import { lembrarAparelho, lerTokens } from "./aparelho";
import { auth } from "./auth";
import { cookieDoAparelho } from "./cookie-do-aparelho";
import {
  contadorDaConta,
  contadorDaTrocaDeSenha,
  contadorDoAparelho,
  contadorDoIp,
} from "./limite";
import { aparelho, session, tentativaEntrada, user } from "./schema";
import { obterSessao } from "./sessao";

vi.mock("server-only", () => ({}));

// O navegador de mentira: o IP, o cookie de sessão e os cookies gravados.
const navegador = vi.hoisted(() => ({
  ip: "",
  sessao: "",
  cookies: new Map<string, string>(),
  opcoes: undefined as unknown,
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
    set: (nome: string, valor: string, opcoes: unknown) => {
      navegador.cookies.set(nome, valor);
      navegador.opcoes = opcoes;
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`redirect:${destino}`);
  },
}));

const NOME = "brigada.aparelho";
const SENHA = "uma-senha-bem-longa";
const usuarios: string[] = [];
const logins: string[] = [];
const ips: string[] = [];
const sessoes: string[] = [];
const aparelhos = new Set<string>();

/** Outro aparelho: sem cookies e em outro endereço. */
function outroNavegador(cookie?: string) {
  navegador.cookies = new Map(cookie ? [[NOME, cookie]] : []);
  navegador.ip = ipAleatorio();
  ips.push(navegador.ip);
}

beforeEach(() => {
  outroNavegador();
  navegador.sessao = "";
});

afterAll(async () => {
  const chaves = [
    ...logins.map(contadorDaConta),
    ...ips.map(contadorDoIp),
    ...sessoes.map(contadorDaTrocaDeSenha),
    ...[...aparelhos].map(contadorDoAparelho),
  ].map((c) => c.chave);
  await db
    .delete(tentativaEntrada)
    .where(inArray(tentativaEntrada.chave, chaves));
  await apagarUsuarios(usuarios);
});

async function criarPessoa() {
  const email = emailAleatorio();
  const cpf = cpfAleatorio();
  logins.push(email, cpf);
  const { id } = await criarContaConfirmada(email, SENHA);
  usuarios.push(id);
  await db.update(user).set({ username: cpf }).where(eq(user.id, id));
  return { id, email, cpf };
}

async function tentar(identificador: string, senha = SENHA): Promise<string> {
  const formulario = new FormData();
  formulario.set("identificador", identificador);
  formulario.set("senha", senha);
  try {
    const { erro } = await entrar({}, formulario);
    return erro ?? "";
  } catch (e) {
    return (e as Error).message;
  }
}

async function aparelhosDe(usuarioId: string) {
  const linhas = await db
    .select()
    .from(aparelho)
    .where(eq(aparelho.usuarioId, usuarioId));
  for (const linha of linhas) aparelhos.add(linha.id);
  return linhas;
}

/** O colega, em outro lugar, erra até bloquear a conta. */
async function bloquearConta(identificador: string) {
  const antes = navegador.cookies;
  const ip = navegador.ip;
  outroNavegador();
  for (let i = 0; i < 5; i++) await tentar(identificador, "senha-errada-1");
  expect(await tentar(identificador)).toMatch(/^Muitas tentativas/);
  navegador.cookies = antes;
  navegador.ip = ip;
}

/** Entra uma vez, e o navegador atual passa a ser conhecido. */
async function conhecer(pessoa: { id: string; cpf: string }): Promise<string> {
  expect(await tentar(pessoa.cpf)).toBe("redirect:/painel");
  await aparelhosDe(pessoa.id);
  const cookie = navegador.cookies.get(NOME);
  if (!cookie) throw new Error("sem cookie de aparelho");
  return cookie;
}

describe("aparelho conhecido", () => {
  it("colega errando o CPF não trava a pessoa no aparelho dela", async () => {
    const pessoa = await criarPessoa();
    await conhecer(pessoa);
    await bloquearConta(pessoa.cpf);
    // Nem o bloqueio do IP a alcança.
    await db.execute(sql`
      insert into tentativa_entrada (chave, falhas, bloqueado_ate)
      values (${contadorDoIp(navegador.ip).chave}, 100, now() + interval '10 minutes')
      on conflict (chave) do update
        set falhas = 100, bloqueado_ate = excluded.bloqueado_ate`);
    expect(await tentar(pessoa.cpf)).toBe("redirect:/painel");
  }, 60_000);

  it("vale para a conta por e-mail e por CPF", async () => {
    const pessoa = await criarPessoa();
    await conhecer(pessoa);
    await bloquearConta(pessoa.email);
    expect(await tentar(pessoa.email)).toBe("redirect:/painel");
  }, 60_000);

  it("o de uma conta não vale para outra", async () => {
    const [ana, beto] = [await criarPessoa(), await criarPessoa()];
    await conhecer(ana);
    await bloquearConta(beto.cpf);
    expect(await tentar(beto.cpf)).toMatch(/^Muitas tentativas/);
  }, 60_000);

  it("cookie forjado segue o caminho comum", async () => {
    const pessoa = await criarPessoa();
    await conhecer(pessoa);
    await bloquearConta(pessoa.cpf);
    for (const forjado of [randomBytes(32).toString("base64url"), "x.y", ""]) {
      outroNavegador(forjado);
      expect(await tentar(pessoa.cpf)).toMatch(/^Muitas tentativas/);
    }
  }, 60_000);

  it("o contador conta+aparelho também limita, sem gastar o da conta", async () => {
    const pessoa = await criarPessoa();
    const cookie = await conhecer(pessoa);
    for (let i = 0; i < 5; i++) {
      expect(await tentar(pessoa.cpf, "senha-errada-1")).toMatch(
        /^E-mail, CPF ou senha incorretos/,
      );
    }
    expect(await tentar(pessoa.cpf)).toMatch(/^Muitas tentativas/);
    outroNavegador();
    expect(await tentar(pessoa.cpf)).toBe("redirect:/painel");
    expect(navegador.cookies.get(NOME)).not.toBe(cookie);
  }, 60_000);

  it("reaproveita o registro e grava só o resumo do token", async () => {
    const pessoa = await criarPessoa();
    const primeiro = await conhecer(pessoa);
    expect(await conhecer(pessoa)).toBe(primeiro);
    const linhas = await aparelhosDe(pessoa.id);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].tokenHash).not.toContain(primeiro);
    expect(primeiro).not.toContain(pessoa.cpf);
    expect(primeiro).not.toContain(pessoa.id);
    expect(navegador.opcoes).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 90 * 24 * 60 * 60,
    });
  });

  it("um tablet compartilhado serve a várias contas", async () => {
    const [ana, beto] = [await criarPessoa(), await criarPessoa()];
    await conhecer(ana);
    const cookie = await conhecer(beto);
    expect(lerTokens(cookie)).toHaveLength(2);
    await bloquearConta(ana.cpf);
    await bloquearConta(beto.cpf);
    expect(await tentar(ana.cpf)).toBe("redirect:/painel");
    expect(await tentar(beto.cpf)).toBe("redirect:/painel");
  }, 60_000);

  it("guarda no máximo 10 por conta, descartando o usado há mais tempo", async () => {
    const pessoa = await criarPessoa();
    const cookies: string[] = [];
    for (let i = 0; i < 10; i++) {
      outroNavegador();
      cookies.push(await conhecer(pessoa));
    }
    // O primeiro volta a ser usado; o mais parado passa a ser o segundo.
    outroNavegador(cookies[0]);
    await conhecer(pessoa);
    outroNavegador();
    await conhecer(pessoa);
    expect(await aparelhosDe(pessoa.id)).toHaveLength(10);

    await bloquearConta(pessoa.cpf);
    outroNavegador(cookies[1]);
    expect(await tentar(pessoa.cpf)).toMatch(/^Muitas tentativas/);
    outroNavegador(cookies[0]);
    expect(await tentar(pessoa.cpf)).toBe("redirect:/painel");
  }, 120_000);

  it("deixa de valer depois de 90 dias sem uso", async () => {
    const pessoa = await criarPessoa();
    await conhecer(pessoa);
    await db.execute(sql`update aparelho
      set ultimo_uso = now() - interval '91 days'
      where usuario_id = ${pessoa.id}`);
    await bloquearConta(pessoa.cpf);
    expect(await tentar(pessoa.cpf)).toMatch(/^Muitas tentativas/);
  }, 60_000);

  it("não é emitido enquanto a senha é provisória", async () => {
    const pessoa = await criarPessoa();
    await db
      .update(user)
      .set({ trocarSenha: true })
      .where(eq(user.id, pessoa.id));
    expect(await tentar(pessoa.cpf)).toBe("redirect:/trocar-senha");
    expect(navegador.cookies.has(NOME)).toBe(false);
    expect(await aparelhosDe(pessoa.id)).toHaveLength(0);
  });

  it("senha errada não emite", async () => {
    const pessoa = await criarPessoa();
    await tentar(pessoa.cpf, "senha-errada-1");
    expect(navegador.cookies.has(NOME)).toBe(false);
  });

  it("trocar a senha apaga os antigos e lembra só este aparelho", async () => {
    const pessoa = await criarPessoa();
    await conhecer(pessoa);
    outroNavegador();
    const cookie = await conhecer(pessoa);

    const entrada = await auth.api.signInEmail({
      body: { email: pessoa.email, password: SENHA },
      returnHeaders: true,
    });
    navegador.sessao = entrada.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const dados = await auth.api.getSession({
      headers: new Headers({ cookie: navegador.sessao }),
    });
    if (dados) sessoes.push(dados.session.id);

    const formulario = new FormData();
    formulario.set("atual", SENHA);
    formulario.set("nova", "outra-senha-bem-longa");
    await expect(trocarSenha({}, formulario)).rejects.toThrow(
      "redirect:/painel",
    );
    const restantes = await aparelhosDe(pessoa.id);
    expect(restantes).toHaveLength(1);
    expect(navegador.cookies.get(NOME)).not.toBe(cookie);

    await bloquearConta(pessoa.cpf);
    outroNavegador(cookie);
    expect(await tentar(pessoa.cpf, "outra-senha-bem-longa")).toMatch(
      /^Muitas tentativas/,
    );
  }, 60_000);

  /** Abre uma sessão de verdade neste navegador. */
  async function abrirSessao(email: string, senha = SENHA) {
    const entrada = await auth.api.signInEmail({
      body: { email, password: senha },
      returnHeaders: true,
    });
    navegador.sessao = entrada.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const dados = await auth.api.getSession({
      headers: new Headers({ cookie: navegador.sessao }),
    });
    if (!dados) throw new Error("sem sessão");
    sessoes.push(dados.session.id);
    return dados.session.id;
  }

  async function trocar(atual: string) {
    const formulario = new FormData();
    formulario.set("atual", atual);
    formulario.set("nova", "outra-senha-bem-longa");
    await expect(trocarSenha({}, formulario)).rejects.toThrow(
      "redirect:/painel",
    );
  }

  it("brigadista: troca a provisória, o colega erra, ele sai, volta e entra", async () => {
    const pessoa = await criarPessoa();
    await db
      .update(user)
      .set({ trocarSenha: true })
      .where(eq(user.id, pessoa.id));
    expect(await tentar(pessoa.cpf)).toBe("redirect:/trocar-senha");
    expect(navegador.cookies.has(NOME)).toBe(false);
    await abrirSessao(pessoa.email);
    await trocar(SENHA);
    expect(await aparelhosDe(pessoa.id)).toHaveLength(1);

    await bloquearConta(pessoa.cpf);
    navegador.sessao = "";
    expect(await tentar(pessoa.cpf, "outra-senha-bem-longa")).toBe(
      "redirect:/painel",
    );
  }, 60_000);

  it("trocar a senha mantém no cookie as outras contas do tablet", async () => {
    const [ana, beto] = [await criarPessoa(), await criarPessoa()];
    await conhecer(ana);
    const antes = lerTokens(await conhecer(beto));
    await abrirSessao(beto.email);
    await trocar(SENHA);
    expect(await aparelhosDe(beto.id)).toHaveLength(1);
    const depois = lerTokens(navegador.cookies.get(NOME));
    expect(depois).toHaveLength(2);
    // O de Ana continua; o de Beto é outro.
    expect(depois.filter((t) => antes.includes(t))).toHaveLength(1);
    await bloquearConta(ana.cpf);
    expect(await tentar(ana.cpf)).toBe("redirect:/painel");
  }, 60_000);

  const usadoHa = async (usuarioId: string, dias: number) =>
    db.execute(sql`update aparelho
      set ultimo_uso = now() - make_interval(days => ${dias}::int)
      where usuario_id = ${usuarioId}`);
  const idadeEmDias = async (usuarioId: string) => {
    const [linha] = await aparelhosDe(usuarioId);
    return Math.floor((Date.now() - linha.ultimoUso.getTime()) / 86_400_000);
  };

  it("usar a sessão renova o aparelho, no máximo uma vez por dia", async () => {
    const pessoa = await criarPessoa();
    await conhecer(pessoa);
    await abrirSessao(pessoa.email);

    await usadoHa(pessoa.id, 80);
    await obterSessao();
    expect(await idadeEmDias(pessoa.id)).toBe(0);

    await db.execute(sql`update aparelho
      set ultimo_uso = now() - interval '23 hours'
      where usuario_id = ${pessoa.id}`);
    const [antes] = await aparelhosDe(pessoa.id);
    await obterSessao();
    expect((await aparelhosDe(pessoa.id))[0].ultimoUso).toEqual(
      antes.ultimoUso,
    );
  });

  it("não renova sem sessão, vencido, nem o de outra pessoa", async () => {
    const [ana, beto] = [await criarPessoa(), await criarPessoa()];
    await conhecer(ana);

    await usadoHa(ana.id, 10);
    navegador.sessao = "";
    await obterSessao();
    expect(await idadeEmDias(ana.id)).toBe(10);

    // Beto, logado no navegador que tem o cookie de Ana.
    await abrirSessao(beto.email);
    await obterSessao();
    expect(await idadeEmDias(ana.id)).toBe(10);

    await usadoHa(ana.id, 91);
    await abrirSessao(ana.email);
    await obterSessao();
    expect(await idadeEmDias(ana.id)).toBe(91);
  });

  it("a sessão acaba no prazo máximo, mesmo em uso", async () => {
    const pessoa = await criarPessoa();
    const id = await abrirSessao(pessoa.email);
    const nascidaHa = (horas: number) =>
      db.execute(sql`update session
        set created_at = now() - make_interval(hours => ${horas}::int)
        where id = ${id}`);

    await nascidaHa(6 * 24);
    expect(await obterSessao()).not.toBeNull();
    await nascidaHa(8 * 24);
    expect(await obterSessao()).toBeNull();
    expect(
      await db.select().from(session).where(eq(session.id, id)),
    ).toHaveLength(0);
  });

  it("super admin: 12 horas", async () => {
    const pessoa = await criarPessoa();
    await db
      .update(user)
      .set({ superAdmin: true })
      .where(eq(user.id, pessoa.id));
    const id = await abrirSessao(pessoa.email);
    await db.execute(sql`update session
      set created_at = now() - interval '13 hours' where id = ${id}`);
    expect(await obterSessao()).toBeNull();
  });

  it("o teto de 10 vale com entradas em paralelo", async () => {
    const pessoa = await criarPessoa();
    await Promise.all(
      Array.from({ length: 25 }, () => lembrarAparelho(pessoa.id, [])),
    );
    expect(await aparelhosDe(pessoa.id)).toHaveLength(10);
  });

  it("token repetido no cookie conta uma vez", () => {
    const [a, b] = ["a".repeat(43), "b".repeat(43)];
    expect(lerTokens(`${a}.${b}.${a}.${a}`)).toEqual([a, b]);
  });

  it("em produção o cookie é __Host- e Secure", () => {
    const { nome, opcoes } = cookieDoAparelho(true);
    expect(nome).toBe("__Host-brigada.aparelho");
    expect(opcoes).toMatchObject({ secure: true, httpOnly: true, path: "/" });
    expect(opcoes).not.toHaveProperty("domain");
  });
});
