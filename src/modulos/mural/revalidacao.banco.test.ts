import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";
import { fichaDoAviso } from "./consulta";

const revalidadas = vi.hoisted(() => [] as string[][]);
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (...pedido: string[]) => {
    revalidadas.push(pedido);
  },
  io: async () => {},
}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

const usuarios: string[] = [];
const ip = ipAleatorio();

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
  requisicao.cookie = "";
}, 60_000);

/** Uma empresa nova, com o dono dela já na sessão do pedido. */
async function entrar() {
  const dono = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(dono.id);
  await criarOrganizacao({
    usuarioId: dono.id,
    nomeDaEmpresa: "Revalida",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(dono.id);
  if (!contexto) throw new Error("sem contexto");
  requisicao.cookie = dono.cookie;
  requisicao.ip = ip;
  return contexto.ator;
}

/** Roda a ação e confere que valeu e o que ela mandou atualizar. */
async function fazer<T extends { erro?: string; campos?: unknown }>(
  nome: string,
  esperado: string[][],
  acao: () => Promise<T>,
) {
  revalidadas.length = 0;
  const resposta = await acao();
  expect([nome, resposta.erro, resposta.campos]).toEqual([
    nome,
    undefined,
    undefined,
  ]);
  expect([nome, revalidadas]).toEqual([nome, esperado]);
  return resposta;
}

const MURAL = [
  ["/mural"],
  ["/painel"],
  ["/pessoas"],
  // O menu: o layout das telas logadas.
  ["/(app)", "layout"],
];

describe("o que as ações do mural mandam atualizar", () => {
  it("as quatro atualizam o mural, o Início, Pessoas e o menu", async () => {
    const ator = await entrar();
    const campos = {
      titulo: "Simulado",
      texto: "Sexta, 10h.",
      prioridade: "normal",
      valeDe: hojeEmBrasilia(),
    };
    const { feito } = await fazer("criarAviso", MURAL, () =>
      acoes.criarAviso({ ...campos, chave: randomUUID() }),
    );
    const { id } = feito as { id: string };
    const versao = async () => {
      const ficha = await fichaDoAviso(ator, id);
      if (!ficha) throw new Error("sem a ficha");
      return ficha.versao;
    };
    await fazer("editarAviso", MURAL, async () =>
      acoes.editarAviso({
        ...campos,
        titulo: "Simulado geral",
        id,
        versao: await versao(),
      }),
    );
    await fazer("marcarComoLido", MURAL, async () =>
      acoes.marcarComoLido({ id, versao: await versao() }),
    );
    await fazer("arquivarAviso", MURAL, () => acoes.arquivarAviso({ id }));
    // Ação nova sem caso aqui: atualizar esta lista.
    // `abrirAviso` só lê (ver janela.banco.test.ts).
    expect(Object.keys(acoes).sort()).toEqual([
      "abrirAviso",
      "arquivarAviso",
      "criarAviso",
      "editarAviso",
      "marcarComoLido",
    ]);
  });
});
