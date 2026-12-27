import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";
import { fichaDaAta } from "./consulta";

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

describe("o que as ações de ata mandam atualizar", () => {
  it("as nove atualizam a tela, o Início, os Alertas, Pessoas e o menu", async () => {
    const dono = await criarContaConfirmada(
      emailAleatorio(),
      "senha-bem-longa",
    );
    usuarios.push(dono.id);
    await criarOrganizacao({
      usuarioId: dono.id,
      nomeDaEmpresa: "Revalida",
      nomeDaUnidade: "Matriz",
      ip,
    });
    const contexto = await carregarContextoDaEmpresa(dono.id);
    if (!contexto) throw new Error("sem contexto");
    const { ator } = contexto;
    requisicao.cookie = dono.cookie;
    requisicao.ip = ip;

    const feitas = new Set<string>();
    async function fazer<T extends { erro?: string }>(
      nome: string,
      acao: () => Promise<T>,
    ) {
      revalidadas.length = 0;
      const resposta = await acao();
      expect([nome, resposta.erro]).toEqual([nome, undefined]);
      expect([nome, revalidadas]).toEqual([
        nome,
        [
          ["/atas"],
          ["/painel"],
          ["/alertas"],
          ["/pessoas"],
          // O menu: o layout das telas logadas.
          ["/(app)", "layout"],
        ],
      ]);
      feitas.add(nome);
      return resposta;
    }

    const hoje = hojeEmBrasilia();
    const pedido = () => ({
      data: hoje,
      titulo: "Reunião ordinária",
      texto: "Pauta: simulado de abandono.",
      participantes: [ator.membroId],
      deliberacoes: [
        {
          responsavelId: ator.membroId,
          prazo: somarDias(hoje, 30),
          texto: "Marcar o simulado",
        },
      ],
    });
    const criar = async () => {
      const { feito } = await fazer("criarAta", () =>
        acoes.criarAta({ ...pedido(), chave: randomUUID() }),
      );
      return (feito as { id: string }).id;
    };
    const ficha = async (id: string) => {
      const achada = await fichaDaAta(ator, id);
      if (!achada) throw new Error("sem a ficha");
      return achada;
    };

    const id = await criar();
    await fazer("editarAta", async () =>
      acoes.editarAta({
        ...pedido(),
        titulo: "Reunião de dezembro",
        id,
        versao: (await ficha(id)).versao,
      }),
    );
    await fazer("publicarAta", async () =>
      acoes.publicarAta({ id, versao: (await ficha(id)).versao }),
    );
    await fazer("mudarParticipantes", () =>
      acoes.mudarParticipantes({ id, entram: [], saem: [] }),
    );
    await fazer("assinarAta", () => acoes.assinarAta({ id, versaoDoTexto: 1 }));
    await fazer("concluirDeliberacao", async () =>
      acoes.concluirDeliberacao({
        id: (await ficha(id)).deliberacoes[0].id,
        concluida: true,
      }),
    );
    await fazer("retificarAta", async () =>
      acoes.retificarAta({
        id,
        versao: (await ficha(id)).versao,
        titulo: "Reunião de dezembro",
        texto: "Pauta: simulado de abandono. Adiado.",
      }),
    );
    await fazer("cancelarAta", () => acoes.cancelarAta({ id }));
    const rascunho = await criar();
    await fazer("excluirAta", () => acoes.excluirAta({ id: rascunho }));
    // Ação nova sem caso aqui derruba a conta.
    expect([...feitas].sort()).toEqual(Object.keys(acoes).sort());
  });
});
