import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import * as convites from "@/modulos/organizacoes/convites";
import { travarEquipe } from "@/modulos/organizacoes/equipe";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import { acharConvite } from "../../../scripts/achar-convite";
import {
  aceitarConvite,
  entrar,
  entrarEAceitarConvite,
  sairSemRedirecionar,
  verConvite,
} from "./acoes";
import { auth } from "./auth";
import * as limite from "./limite";
import { session } from "./schema";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("@/db/teste/requisicao");
  return nextHeaders;
});
vi.mock("next/navigation", async () => {
  const { nextNavigation } = await import("@/db/teste/requisicao");
  return nextNavigation;
});

const SENHA = "uma-senha-bem-longa";
const usuarios: string[] = [];

beforeEach(async () => {
  await aguardarEnvios();
  vi.restoreAllMocks();
  requisicao.ip = ipAleatorio();
  requisicao.cookie = "";
  requisicao.gravados.clear();
  caixaDeSaida.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
});

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
  return f;
};

async function resposta(acao: () => Promise<unknown>) {
  try {
    return await acao();
  } catch (erro) {
    return (erro as Error).message;
  }
}

async function conta() {
  const email = emailAleatorio();
  const c = await criarContaConfirmada(email, SENHA);
  usuarios.push(c.id);
  return { ...c, email };
}

async function empresa() {
  const dona = await conta();
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Convite",
    nomeDaUnidade: "Matriz",
    ip: requisicao.ip,
  });
  const contexto = await carregarContextoDaEmpresa(dona.id);
  if (!contexto) throw new Error("sem empresa");
  return { ...dona, ator: contexto.ator };
}

/** Convida o e-mail para uma empresa nova e devolve o token. */
async function convidado(email: string) {
  const e = await empresa();
  const cargoId = (await listarCargos(e.ator)).find(
    (c) => c.nome === "Brigadista",
  )?.id;
  const dados = { nome: "Pessoa", email, cargoId };
  await convites.convidar(e.ator, dados, requisicao.ip);
  await aguardarEnvios();
  const token = caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1];
  if (!token) throw new Error("sem token");
  return { token, ator: e.ator };
}

const entrarNoConvite = (token: string, senha = SENHA) =>
  resposta(() => entrarEAceitarConvite({}, form({ token, senha })));

describe("entrar e aceitar", () => {
  it("entra, aceita e vai para o painel", async () => {
    const c = await conta();
    const { token, ator } = await convidado(c.email);
    expect(await entrarNoConvite(token)).toBe("redirect:/painel");
    const contexto = await carregarContextoDaEmpresa(c.id);
    expect(contexto?.organizacao.id).toBe(ator.organizacaoId);
    expect(await verConvite(token)).toMatchObject({ motivo: "link-invalido" });
  });

  it("senha errada não aceita, e a trava é a mesma do entrar", async () => {
    const c = await conta();
    const { token } = await convidado(c.email);
    for (let i = 0; i < 5; i++) {
      expect(await entrarNoConvite(token, "senha-errada-longa")).toEqual({
        erro: expect.stringMatching(/^E-mail, CPF ou senha/),
      });
    }
    const travada = { erro: expect.stringContaining("Muitas tentativas") };
    expect(await entrarNoConvite(token)).toMatchObject(travada);
    expect(
      await entrar({}, form({ identificador: c.email, senha: SENHA })),
    ).toMatchObject(travada);
    expect(await carregarContextoDaEmpresa(c.id)).toBeNull();
    expect(await convites.lerConvite(token)).not.toBeNull();
  }, 60_000);

  it("quem está em outra empresa entra, mas não aceita", async () => {
    const outra = await empresa();
    const { token } = await convidado(outra.email);
    expect(await entrarNoConvite(token)).toMatchObject({
      motivo: "outra-empresa",
    });
    expect(requisicao.gravados.get("brigada.session_token")).toBeTruthy();
  });

  it("se o aceite falha depois da senha, avisa que já entrou", async () => {
    const c = await conta();
    const { token } = await convidado(c.email);
    vi.spyOn(convites, "aceitarConvite").mockRejectedValueOnce(
      new Error("caiu"),
    );
    expect(await entrarNoConvite(token)).toMatchObject({ motivo: "entrou" });
  });

  it("token inválido e navegador já logado", async () => {
    expect(await entrarNoConvite(randomUUID())).toMatchObject({
      motivo: "link-invalido",
    });
    const c = await conta();
    const { token } = await convidado(c.email);
    requisicao.cookie = (await conta()).cookie;
    expect(await entrarNoConvite(token)).toMatchObject({
      motivo: "outra-conta",
    });
  });
});

describe("fila da empresa cheia", () => {
  it("ler o convite não espera; aceitar devolve o nome e a tentativa", async () => {
    const { token, ator } = await convidado(emailAleatorio());
    let soltar = () => {};
    const segurando = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    let entrou = () => {};
    const naTrava = new Promise<void>((resolve) => {
      entrou = resolve;
    });
    const outra = db.transaction(async (tx) => {
      await travarEquipe(tx, ator.organizacaoId);
      entrou();
      await segurando;
    });
    await naTrava;
    const devolver = vi.spyOn(limite, "devolverTentativas");
    try {
      // Com a fila ocupada, a tela do convite ainda abre.
      expect(await convites.lerConvite(token)).not.toBeNull();
      expect(await verConvite(token)).toMatchObject({ modo: "criar-conta" });
      expect(
        await aceitarConvite({}, form({ token, nome: "Rita", senha: SENHA })),
      ).toEqual({
        erro: expect.stringContaining("Tente de novo"),
        valores: { nome: "Rita" },
      });
    } finally {
      soltar();
      await outra;
    }
    expect(devolver.mock.calls.at(-1)?.[0].length).toBeGreaterThan(0);
  }, 60_000);
});

describe("tela do convite", () => {
  it("verConvite diz a conta em uso e avisa da outra empresa", async () => {
    const outraEmpresa = await empresa();
    const { token } = await convidado(outraEmpresa.email);
    expect(await verConvite(token)).toMatchObject({ modo: "entrar" });
    const estranho = await conta();
    requisicao.cookie = estranho.cookie;
    expect(await verConvite(token)).toMatchObject({
      modo: "outra-conta",
      contaEmUso: estranho.email,
    });
    requisicao.cookie = outraEmpresa.cookie;
    expect(await verConvite(token)).toMatchObject({ modo: "outra-empresa" });

    const livre = await conta();
    const segundo = await convidado(livre.email);
    requisicao.cookie = livre.cookie;
    expect(await verConvite(segundo.token)).toMatchObject({ modo: "aceitar" });
  });

  it("aceitarConvite devolve o motivo de cada recusa", async () => {
    const outraEmpresa = await empresa();
    const { token } = await convidado(outraEmpresa.email);
    const aceitar = () => aceitarConvite({}, form({ token }));
    expect(await aceitar()).toMatchObject({ motivo: "entrar" });
    requisicao.cookie = (await conta()).cookie;
    expect(await aceitar()).toMatchObject({ motivo: "outra-conta" });
    requisicao.cookie = outraEmpresa.cookie;
    expect(await aceitar()).toMatchObject({ motivo: "outra-empresa" });
  });

  it("sai sem redirecionar", async () => {
    const c = await conta();
    requisicao.cookie = c.cookie;
    await expect(sairSemRedirecionar()).resolves.toBeUndefined();
    expect(
      await db.select().from(session).where(eq(session.userId, c.id)),
    ).toHaveLength(0);
  });

  it("se a sessão não abre depois de criar a conta, a entrada explica", async () => {
    const email = emailAleatorio();
    const { token } = await convidado(email);
    vi.spyOn(auth.api, "abrirSessaoConfirmada").mockRejectedValueOnce(
      new Error("sem sessão"),
    );
    const campos = { token, nome: "Pessoa", senha: SENHA };
    expect(await resposta(() => aceitarConvite({}, form(campos)))).toBe(
      "redirect:/entrar?aviso=convite-aceito",
    );
    const contas = await db.query.user.findMany({
      where: (u, { eq }) => eq(u.email, email),
    });
    usuarios.push(...contas.map((u) => u.id));
  });
});

describe("link:convite", () => {
  it("acha o convite em qualquer empresa e troca o link", async () => {
    const email = emailAleatorio();
    const { token } = await convidado(email);
    const achado = await acharConvite(urlDoDono(), email);
    if (!achado) throw new Error("não achou");
    const link = await convites.linkParaConvite(
      achado.organizacao_id,
      achado.id,
    );
    const novo = link?.split("#")[1] ?? "";
    expect(await convites.lerConvite(novo)).toMatchObject({ email });
    expect(await convites.lerConvite(token)).toBeNull();
    expect(await acharConvite(urlDoDono(), emailAleatorio())).toBeNull();
  });
});
