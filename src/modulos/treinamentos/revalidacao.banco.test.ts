import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";
import { fichaDoTreinamento, tiposDeTreinamento } from "./consulta";

const revalidadas = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (pagina: string) => {
    revalidadas.push(pagina);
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

async function conta() {
  const c = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(c.id);
  return c;
}

describe("o que as ações de treinamento mandam atualizar", () => {
  it("as nove atualizam a tela, Pessoas, o Início e os Alertas", async () => {
    const dono = await conta();
    await criarOrganizacao({
      usuarioId: dono.id,
      nomeDaEmpresa: "Revalida",
      nomeDaUnidade: "Matriz",
      ip,
    });
    const contexto = await carregarContextoDaEmpresa(dono.id);
    if (!contexto) throw new Error("sem contexto");
    const { ator } = contexto;
    const outra = await conta();
    const [{ id: colega }] = await comContexto(ator, (tx) =>
      tx
        .insert(membro)
        .values({ organizacaoId: ator.organizacaoId, usuarioId: outra.id })
        .returning(),
    );
    requisicao.cookie = dono.cookie;
    requisicao.ip = ip;

    const feitas: string[] = [];
    async function fazer<T extends { erro?: string }>(
      nome: string,
      acao: () => Promise<T>,
    ) {
      revalidadas.length = 0;
      const resposta = await acao();
      expect([nome, resposta.erro]).toEqual([nome, undefined]);
      expect([nome, revalidadas]).toEqual([
        nome,
        ["/treinamentos", "/pessoas", "/painel", "/alertas"],
      ]);
      feitas.push(nome);
      return resposta;
    }

    await fazer("criarTipo", () =>
      acoes.criarTipo({ nome: "Brigada nova", validadeMeses: 12 }),
    );
    const tipo = (await tiposDeTreinamento(ator)).find(
      (t) => t.nome === "Brigada nova",
    );
    if (!tipo) throw new Error("sem o tipo");
    await fazer("editarTipo", () =>
      acoes.editarTipo({
        id: tipo.id,
        versao: tipo.versao,
        nome: "Brigada nova",
        validadeMeses: 24,
      }),
    );

    const campos = {
      tipoId: tipo.id,
      data: hojeEmBrasilia(),
      cargaHoraria: 4,
      instrutorNome: "Bombeiro de fora",
    };
    const { feito } = await fazer("criarTreinamento", () =>
      acoes.criarTreinamento({
        ...campos,
        chave: randomUUID(),
        participantes: [ator.membroId],
      }),
    );
    const id = (feito as { id: string }).id;
    const versao = async () => {
      const ficha = await fichaDoTreinamento(ator, id);
      if (!ficha) throw new Error("sem a ficha");
      return ficha.versao;
    };
    await fazer("editarTreinamento", async () =>
      acoes.editarTreinamento({
        ...campos,
        cargaHoraria: 8,
        id,
        versao: await versao(),
      }),
    );
    await fazer("mudarParticipantes", () =>
      acoes.mudarParticipantes({ id, entram: [colega], saem: [] }),
    );
    await fazer("confirmarPresenca", () => acoes.confirmarPresenca({ id }));
    await fazer("marcarPresenca", () =>
      acoes.marcarPresenca({ id, membroIds: [colega], presenca: "presente" }),
    );
    await fazer("fecharTreinamento", () => acoes.fecharTreinamento({ id }));
    await fazer("cancelarTreinamento", () => acoes.cancelarTreinamento({ id }));
    // Ação nova sem caso aqui derruba a conta.
    expect(feitas.sort()).toEqual(Object.keys(acoes).sort());
  });
});
