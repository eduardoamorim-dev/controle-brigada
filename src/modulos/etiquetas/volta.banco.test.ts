import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { equipamento } from "@/modulos/equipamentos/schema";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { entrar, trocarSenha } from "@/modulos/identidade/acoes";
import { user } from "@/modulos/identidade/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { responderEtiqueta } from "./destino";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

const SENHA = "senha-de-teste-bem-longa";
const VOLTA = "brigada.volta";
const usuarios: string[] = [];

beforeEach(() => {
  requisicao.ip = ipAleatorio();
  requisicao.cookie = "";
  requisicao.gravados.clear();
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

/** Uma empresa com um extintor; devolve o código do QR dele. */
async function empresa() {
  const email = emailAleatorio();
  const conta = await criarContaConfirmada(email, SENHA);
  usuarios.push(conta.id);
  const ip = ipAleatorio();
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Etiquetas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(conta.id);
  if (!contexto) throw new Error("sem empresa");
  const { ator } = contexto;
  const [matriz] = await estruturaDaEmpresa(ator);
  const predio = await criarEdificacao(
    ator,
    { unidadeId: matriz.id, nome: "Sede", pavimentos: ["Térreo"] },
    ip,
  );
  const [terreo] = await comContexto(contextoDe(ator), (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, predio.id)),
  );
  const { ids } = await adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 1,
      codigo: "EXT-001",
      localId: terreo.id,
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  const [q] = await comContexto(contextoDe(ator), (tx) =>
    tx.select().from(equipamento).where(eq(equipamento.id, ids[0])),
  );
  return { ...conta, email, equipamentoId: ids[0], qr: q.qr };
}

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
  return f;
}

/** O erro do redirect leva o destino: a página final, nunca /q. */
async function destino(acao: Promise<unknown>) {
  const erro = await acao.then(
    () => {
      throw new Error("não redirecionou");
    },
    (e: Error) => e,
  );
  const para = erro.message.replace("redirect:", "");
  expect(para.startsWith("/q/")).toBe(false);
  return para;
}

const comSenha = (email: string) =>
  entrar({}, formulario({ identificador: email, senha: SENHA }));

describe("voltar para a etiqueta depois de entrar", () => {
  it("vai direto à ficha, apaga o cookie e a próxima pessoa vai ao painel", async () => {
    const minha = await empresa();
    const outra = await empresa();
    requisicao.gravados.set(VOLTA, minha.qr);
    expect(await destino(comSenha(minha.email))).toBe(
      `/equipamentos/extintores/${minha.equipamentoId}?etiqueta=${minha.qr}`,
    );
    expect(requisicao.gravados.get(VOLTA)).toBe("");
    requisicao.gravados.delete(VOLTA);
    expect(await destino(comSenha(outra.email))).toBe("/painel");
  }, 60_000);

  it.each([
    ["naoexistenaoexis", "/etiqueta-nao-encontrada"],
    ["https://mau.test", "/painel"],
    ["//mau.test/abcde", "/painel"],
  ])(
    "entrar com o cookie %s",
    async (cookie, para) => {
      const { email } = await empresa();
      requisicao.gravados.set(VOLTA, cookie);
      expect(await destino(comSenha(email))).toBe(para);
      expect(requisicao.gravados.get(VOLTA)).toBe("");
    },
    60_000,
  );

  it("senha provisória: o cookie fica até a senha nova", async () => {
    const pessoa = await empresa();
    await db
      .update(user)
      .set({ trocarSenha: true })
      .where(eq(user.id, pessoa.id));
    requisicao.gravados.set(VOLTA, pessoa.qr);
    expect(await destino(comSenha(pessoa.email))).toBe("/trocar-senha");
    expect(requisicao.gravados.get(VOLTA)).toBe(pessoa.qr);

    requisicao.cookie = pessoa.cookie;
    const antes = await responderEtiqueta(pessoa.qr);
    expect(antes.headers.get("location")).toBe("/trocar-senha");

    expect(
      await destino(
        trocarSenha(
          {},
          formulario({ atual: SENHA, nova: "outra-senha-bem-longa" }),
        ),
      ),
    ).toBe(
      `/equipamentos/extintores/${pessoa.equipamentoId}?etiqueta=${pessoa.qr}`,
    );
    expect(requisicao.gravados.get(VOLTA)).toBe("");
  }, 60_000);
});

describe("GET /q/<código>", () => {
  it("sem sessão: entrar, com o código guardado só se tiver o formato", async () => {
    const certo = await responderEtiqueta("mR3xT0kQ8vLzP2wY");
    const torto = await responderEtiqueta("https://mau.test");
    for (const r of [certo, torto]) {
      expect(r.headers.get("location")).toBe("/entrar?aviso=etiqueta");
      expect(r.headers.get("cache-control")).toContain("no-store");
    }
    expect(certo.cookies.get(VOLTA)?.value).toBe("mR3xT0kQ8vLzP2wY");
    expect(torto.cookies.get(VOLTA)).toBeUndefined();
  });

  it("com sessão: a ficha, ou a mesma resposta para o resto", async () => {
    const minha = await empresa();
    const outra = await empresa();
    requisicao.cookie = minha.cookie;

    const achou = await responderEtiqueta(minha.qr);
    expect(achou.headers.get("location")).toBe(
      `/equipamentos/extintores/${minha.equipamentoId}?etiqueta=${minha.qr}`,
    );
    expect(achou.cookies.get(VOLTA)).toMatchObject({ value: "", maxAge: 0 });

    const semAchar = await Promise.all(
      [outra.qr, "naoexistenaoexis", "torto"].map(async (codigo) => {
        const r = await responderEtiqueta(codigo);
        return [
          r.status,
          r.headers.get("location"),
          r.headers.get("set-cookie"),
        ];
      }),
    );
    expect(semAchar[0][1]).toBe("/etiqueta-nao-encontrada");
    expect(semAchar[1]).toEqual(semAchar[0]);
    expect(semAchar[2]).toEqual(semAchar[0]);
  }, 60_000);
});
