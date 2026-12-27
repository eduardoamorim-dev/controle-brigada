import "@/db/teste/ambiente";
import { afterAll, describe, expect, it, vi } from "vitest";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import * as auditoria from "@/modulos/auditoria/acoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";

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

const AUDITORIA = [["/empresa/auditoria"], ["/configuracoes"]];

describe("o que as exportações mandam atualizar", () => {
  it("relatório, folha e arquivo da auditoria atualizam as duas telas", async () => {
    await entrar();
    await fazer("exportarRelatorio", AUDITORIA, () =>
      acoes.exportarRelatorio("equipamentos"),
    );
    await fazer("prepararFolha", AUDITORIA, () =>
      acoes.prepararFolha("inspecoes"),
    );
    await fazer("exportarAuditoria", AUDITORIA, () =>
      auditoria.exportarAuditoria({}),
    );
    // Ação nova sem caso aqui: atualizar estas listas.
    expect(Object.keys(acoes).sort()).toEqual([
      "exportarRelatorio",
      "prepararFolha",
    ]);
    expect(Object.keys(auditoria).sort()).toEqual([
      "buscarAuditoria",
      "detalharRegistro",
      "exportarAuditoria",
    ]);
  });
});
