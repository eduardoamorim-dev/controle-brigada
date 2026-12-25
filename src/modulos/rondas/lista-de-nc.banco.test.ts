import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAlertas } from "@/modulos/alertas/consulta";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { painel } from "@/modulos/painel/consulta";
import { listarMaisNaoConformidades } from "./acoes";
import { esperandoVoce, listarNaoConformidades } from "./consulta";

vi.mock("server-only", () => ({}));
// `io` é o que a leitura da sessão espera antes de ir ao banco: fora do
// Next resolve na hora.
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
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

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

/** Uma empresa com dois prédios, um extintor em cada um. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Lista",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const predio = async (nome: string, codigo: string) => {
    const { id } = await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome, pavimentos: ["Térreo"] },
      ip,
    );
    const [terreo] = await comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, id)),
    );
    const { ids } = await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 1,
        codigo,
        localId: terreo.id,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    );
    return { id, equipamentoId: ids[0] };
  };
  return {
    ator,
    cookie: conta.cookie,
    unidadeId: matriz.id,
    sede: await predio("Sede", "EXT-001"),
    anexo: await predio("Anexo", "EXT-002"),
  };
}

type Nc = {
  numero: number;
  situacao?: "aberta" | "em_atendimento" | "concluida";
  prazo?: string;
  gravidade?: "alta" | "media" | "baixa";
  responsavelId?: string;
  concluidaEm?: string;
};

async function semear(
  ator: Ator,
  onde: { id: string; equipamentoId: string },
  lista: Nc[],
) {
  await comContexto(ator, async (tx) => {
    for (const n of lista) {
      const situacao = n.situacao ?? "aberta";
      await tx.execute(sql`insert into nao_conformidade (organizacao_id,
          numero, equipamento_id, edificacao_id, titulo, gravidade,
          aberta_por, situacao, prazo, responsavel_id, concluida_em)
        values (${ator.organizacaoId}, ${n.numero}, ${onde.equipamentoId},
          ${onde.id}, ${`Problema ${n.numero}`}, ${n.gravidade ?? "media"},
          ${ator.usuarioId}, ${situacao}, ${n.prazo ?? null},
          ${n.responsavelId ?? null},
          ${situacao === "concluida" ? (n.concluidaEm ?? "2026-01-01") : null})`);
    }
  });
}

async function soDaSede(e: Awaited<ReturnType<typeof empresa>>) {
  const { id: cargoId } = await criarCargo(
    e.ator,
    {
      nome: "Da sede",
      descricao: "",
      permissoes: ["nao_conformidades.ver"],
    },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: e.unidadeId,
      edificacaoId: e.sede.id,
    });
  });
  return { ator: await atorDe(conta.id), cookie: conta.cookie };
}

const numeros = (r: { itens: { numero: number }[] }) =>
  r.itens.map((i) => i.numero);

describe("lista de não-conformidades agrupada", () => {
  it("separa por situação e conta só o que a pessoa alcança", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [
      { numero: 1, situacao: "em_atendimento", prazo: "2020-01-01" },
      { numero: 2, prazo: "2099-01-01" },
      { numero: 3, gravidade: "alta" },
      { numero: 4, prazo: "2020-01-01", gravidade: "baixa" },
      { numero: 5, situacao: "concluida" },
    ]);
    await semear(e.ator, e.anexo, [
      { numero: 6 },
      { numero: 7, situacao: "concluida" },
    ]);

    // A ordem de sempre não mudou: atrasadas primeiro, e as sem prazo depois
    // das que têm um.
    expect(numeros(await listarNaoConformidades(e.ator))).toEqual([
      1, 4, 2, 3, 6,
    ]);
    const agrupada = await listarNaoConformidades(e.ator, {
      porSituacao: true,
    });
    expect(numeros(agrupada)).toEqual([4, 3, 2, 6, 1]);
    expect(agrupada.grupos).toEqual({
      aberta: 4,
      em_atendimento: 1,
      concluida: 0,
    });
    expect(agrupada.total).toBe(5);
    expect(agrupada.numeros).toMatchObject({
      abertas: 4,
      emAtendimento: 1,
      vencidas: 2,
      concluidas: 2,
    });

    const concluidas = await listarNaoConformidades(e.ator, {
      situacao: "concluida",
    });
    expect(concluidas.total).toBe(2);
    // O total e os grupos são do filtro; os números do alto, não.
    const daBusca = await listarNaoConformidades(e.ator, { busca: "ext-002" });
    expect(daBusca.total).toBe(1);
    expect(daBusca.numeros).toEqual(agrupada.numeros);

    const { ator: zelador } = await soDaSede(e);
    const dele = await listarNaoConformidades(zelador, { porSituacao: true });
    expect(dele.total).toBe(4);
    expect(dele.numeros).toMatchObject({ abertas: 3, concluidas: 1 });
    for (const filtros of [
      { busca: "ext-002" },
      { edificacaoId: e.anexo.id },
    ]) {
      const r = await listarNaoConformidades(zelador, filtros);
      expect([r.total, r.itens.length]).toEqual([0, 0]);
    }
  });

  it("a grave sem prazo só perde para as vencidas", async () => {
    const e = await empresa();
    const hoje = hojeEmBrasilia();
    // O prazo vazio só existe em dado antigo ou importado: vai direto no banco.
    await semear(e.ator, e.sede, [
      { numero: 1, gravidade: "baixa" },
      { numero: 2, gravidade: "media" },
      { numero: 3, prazo: "2099-01-01", gravidade: "alta" },
      { numero: 4, prazo: hoje, gravidade: "baixa" },
      { numero: 5, gravidade: "alta" },
      { numero: 6, prazo: "2020-01-01", gravidade: "baixa" },
      { numero: 7, prazo: "2019-01-01", gravidade: "baixa" },
      { numero: 8, prazo: "2099-01-01", gravidade: "media" },
      { numero: 9, gravidade: "alta" },
      { numero: 10, prazo: "2099-01-01", gravidade: "alta" },
      { numero: 11, situacao: "em_atendimento", prazo: "2099-01-01" },
      { numero: 12, situacao: "em_atendimento", gravidade: "alta" },
    ]);
    const r = await listarNaoConformidades(e.ator, { porSituacao: true });
    expect(numeros(r)).toEqual([7, 6, 5, 9, 4, 3, 10, 8, 2, 1, 12, 11]);
  });

  it("nas concluídas, a mais recente primeiro e a data em cada uma", async () => {
    const e = await empresa();
    const feita = (numero: number, concluidaEm: string, prazo: string) => ({
      numero,
      situacao: "concluida" as const,
      concluidaEm,
      prazo,
    });
    await semear(e.ator, e.sede, [
      feita(1, "2026-03-01T12:00:00Z", "2020-01-01"),
      feita(2, "2026-05-01T12:00:00Z", "2099-01-01"),
      feita(3, "2026-04-01T12:00:00Z", "2021-01-01"),
      { numero: 4 },
    ]);
    const r = await listarNaoConformidades(e.ator, {
      situacao: "concluida",
      porSituacao: true,
    });
    expect(numeros(r)).toEqual([2, 3, 1]);
    expect(r.itens[0].concluidaEm).toEqual(new Date("2026-05-01T12:00:00Z"));
    const abertas = await listarNaoConformidades(e.ator);
    expect(abertas.itens.map((i) => i.concluidaEm)).toEqual([null]);
  });

  it("id torto no filtro é ignorado, e não vira falha do banco", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [{ numero: 1 }]);
    // 36 caracteres que o banco não lê como id.
    const torto = "-".repeat(36);
    const lugar = { unidadeId: torto, edificacaoId: torto };

    const r = await listarNaoConformidades(e.ator, {
      ...lugar,
      responsavelId: torto,
    });
    expect(numeros(r)).toEqual([1]);
    expect((await listarAlertas(e.ator, lugar)).total).toBeGreaterThan(0);
    expect((await painel(e.ator, lugar)).atencao?.ncs).toMatchObject({
      abertas: 1,
    });
    expect(await esperandoVoce(e.ator, torto)).toEqual({
      justificativas: [],
      falhas: [],
    });
  });

  it("pela ação, o id do responsável não sai do servidor", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [
      { numero: 1, responsavelId: e.ator.membroId },
      { numero: 2 },
    ]);
    await semear(e.ator, e.anexo, [{ numero: 3 }]);
    const zelador = await soDaSede(e);

    requisicao.cookie = zelador.cookie;
    // O que vem do navegador pode vir torto.
    const r = await listarMaisNaoConformidades(
      { busca: "problema\u0000", porSituacao: true },
      Number.NaN,
    );
    expect(numeros(r)).toEqual([1, 2]);
    expect(r.itens.map((i) => i.temResponsavel)).toEqual([true, false]);
    expect(r.itens.some((i) => "responsavelId" in i)).toBe(false);
    expect((await listarMaisNaoConformidades(undefined)).total).toBe(2);
    requisicao.cookie = "";
  });
});
