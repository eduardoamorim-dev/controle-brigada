import "@/db/teste/ambiente";
import { afterAll, describe, expect, it, vi } from "vitest";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";
import { dadosDaEmpresa } from "./dados-da-empresa";
import { listarCargos } from "./servico";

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

const formulario = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.append(nome, valor);
  return f;
};
const MENU = ["/(app)", "layout"];
const CARGOS = [["/empresa/cargos"], ["/configuracoes"]];

describe("o que Configurações manda atualizar", () => {
  it("cargos e dados da empresa atualizam as duas telas, e o menu quando muda", async () => {
    const ator = await entrar();
    const novo = {
      nome: "Zelador",
      descricao: "",
      permissoes: "equipamentos.ver",
    };
    const { id } = await fazer("criarCargo", CARGOS, () =>
      acoes.criarCargo({}, formulario(novo)),
    );
    const cargo = (await listarCargos(ator)).find((c) => c.id === id);
    if (!cargo) throw new Error("sem o cargo");
    await fazer("editarCargo", [...CARGOS, MENU], () =>
      acoes.editarCargo(
        {},
        formulario({
          ...novo,
          nome: "Zelador chefe",
          id: cargo.id,
          versao: cargo.versao,
        }),
      ),
    );
    await fazer("excluirCargo", CARGOS, () =>
      acoes.excluirCargo({}, formulario({ id: cargo.id })),
    );
    const dados = await dadosDaEmpresa(ator);
    await fazer(
      "salvarDadosDaEmpresa",
      [["/empresa/dados"], ["/configuracoes"], MENU],
      () =>
        acoes.salvarDadosDaEmpresa(
          {},
          formulario({ nome: "Outro nome", versao: dados.versao }),
        ),
    );
  });
});
