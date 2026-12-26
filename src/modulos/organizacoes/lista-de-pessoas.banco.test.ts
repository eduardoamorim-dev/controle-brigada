import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  situacaoDasPessoas,
  tiposDeTreinamento,
} from "@/modulos/treinamentos/consulta";
import * as treinos from "@/modulos/treinamentos/operacoes";
import { criarCargo } from "./cargos";
import { convidar } from "./convites";
import { listarPessoas } from "./lista-de-pessoas";
import { listarEquipe } from "./pessoas";
import { AcessoNegado, type Ator } from "./pode";
import { atribuicaoCargo, membro } from "./schema";
import { carregarContextoDaEmpresa, criarOrganizacao } from "./servico";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// A lista nova de Pessoas não decide quem vê quem: fatia a lista de hoje. A
// prova é comparar, para cada público, com `listarEquipe` e com
// `situacaoDasPessoas`.

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];
const HOJE = hojeEmBrasilia();

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

async function novaEmpresa(nome: string) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: nome,
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  return { ator, unidadeId: matriz.id };
}

const novoCargo = async (dono: Ator, permissoes: string[]) =>
  (
    await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    )
  ).id;

/** Uma pessoa da empresa; sem `cargoId`, sem cargo nenhum. */
async function pessoa(
  dono: Ator,
  nome: string,
  cargoId: string | null,
  unidadeId: string | null = null,
  edificacaoId: string | null = null,
) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id, nome })
      .returning();
    if (cargoId) {
      await tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId,
        edificacaoId,
      });
    }
  });
  return atorDe(conta.id);
}

/** A lista sem a coluna nova: tem de ser a de hoje. */
const semTreinamento = (
  itens: Awaited<ReturnType<typeof listarPessoas>>["itens"],
) => itens.map(({ treinamento: _fora, ...p }) => p);

let dono: Ator;
let unidadeId: string;
let sede: string;
let anexo: string;
let brigadista: string;
let jose: Ator;
let bia: Ator;
let chefeDaSede: Ator;
let atribuidor: Ator;
let soInspeciona: Ator;
let outra: Ator;
let venceu: string;

beforeAll(async () => {
  ({ ator: dono, unidadeId } = await novaEmpresa("Pessoas A"));
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        dono,
        { unidadeId, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  sede = await predio("Sede");
  anexo = await predio("Anexo");
  brigadista = await novoCargo(dono, ["rondas.inspecionar"]);
  jose = await pessoa(dono, "José da Sede", brigadista, unidadeId, sede);
  bia = await pessoa(dono, "Bia do Anexo", brigadista, unidadeId, anexo);
  await pessoa(dono, "Caio sem cargo", null);
  chefeDaSede = await pessoa(
    dono,
    "Chefe da Sede",
    await novoCargo(dono, ["brigada.ver"]),
    unidadeId,
    sede,
  );
  atribuidor = await pessoa(
    dono,
    "Quem dá cargo",
    await novoCargo(dono, ["empresa.atribuir"]),
  );
  soInspeciona = await pessoa(
    dono,
    "Só inspeciona",
    brigadista,
    unidadeId,
    sede,
  );
  await convidar(
    dono,
    {
      nome: "Convidada",
      email: emailAleatorio(),
      cargoId: brigadista,
      // A unidade de um prédio nunca vem do pedido: só o prédio.
      edificacaoId: sede,
    },
    ip,
  );
  await aguardarEnvios();

  // O José com certificado vencido; a Bia, em dia.
  const [curso] = await tiposDeTreinamento(dono);
  const turma = async (data: string, de: Ator) => {
    const { id } = await treinos.criarTreinamento(
      dono,
      {
        chave: randomUUID(),
        tipoId: curso.id,
        data,
        cargaHoraria: 4,
        instrutorNome: "Bombeiro de fora",
        participantes: [de.membroId],
      },
      ip,
    );
    await treinos.marcarPresenca(
      dono,
      { id, membroIds: [de.membroId], presenca: "presente" },
      ip,
    );
    await treinos.fecharTreinamento(dono, { id }, ip);
  };
  await turma(somarDias(HOJE, -500), jose);
  await turma(somarDias(HOJE, -10), bia);
  const dele = (await situacaoDasPessoas(dono)).find(
    (p) => p.membroId === jose.membroId,
  );
  venceu = dele?.certificados[0].venceEm ?? "";

  ({ ator: outra } = await novaEmpresa("Pessoas B"));
}, 180_000);

describe("listarPessoas", () => {
  it("entrega a cada público as mesmas pessoas e os mesmos dados de hoje", async () => {
    for (const ator of [dono, chefeDaSede, atribuidor, outra]) {
      const hoje = await listarEquipe(ator);
      const nova = await listarPessoas(ator);
      expect(semTreinamento(nova.itens)).toEqual(hoje);
      expect(nova.total).toBe(hoje.length);
      expect(nova.abas.todas).toBe(hoje.length);
      expect(nova.temMais).toBe(false);
    }
    // Quem vê só a Sede não recebe quem só tem cargo no Anexo.
    const daSede = (await listarPessoas(chefeDaSede)).itens.map((p) => p.nome);
    expect(daSede).toContain("José da Sede");
    expect(daSede).not.toContain("Bia do Anexo");
    expect(daSede).not.toContain("Caio sem cargo");
  });

  it("recusa quem a lista de hoje recusa", async () => {
    await expect(listarPessoas(soInspeciona)).rejects.toBeInstanceOf(
      AcessoNegado,
    );
    await expect(listarEquipe(soInspeciona)).rejects.toBeInstanceOf(
      AcessoNegado,
    );
  });

  it("não mistura empresas", async () => {
    const dela = await listarPessoas(outra);
    expect(dela.itens).toHaveLength(1);
    expect(dela.itens[0].euMesmo).toBe(true);
  });

  it("conta cada aba pelo que ela abre", async () => {
    const { abas } = await listarPessoas(dono);
    // Dono, José, Bia, Caio, Chefe, Quem dá cargo, Só inspeciona e o convite.
    expect(abas).toEqual({ todas: 8, brigada: 6, treinamento: 1, convite: 1 });
    for (const aba of ["todas", "brigada", "treinamento", "convite"] as const) {
      const lista = await listarPessoas(dono, { aba });
      expect(lista.aba).toBe(aba);
      expect(lista.total).toBe(abas[aba]);
      expect(lista.itens).toHaveLength(abas[aba]);
      // As contagens não mudam com a aba escolhida.
      expect(lista.abas).toEqual(abas);
    }
    const aRenovar = await listarPessoas(dono, { aba: "treinamento" });
    expect(aRenovar.itens.map((p) => p.nome)).toEqual(["José da Sede"]);
    const convites = await listarPessoas(dono, { aba: "convite" });
    expect(convites.itens.map((p) => p.tipo)).toEqual(["convite"]);
    // Aba que não existe é "todas".
    expect((await listarPessoas(dono, { aba: "x" })).aba).toBe("todas");
  });

  it("mostra a validade só de quem a pessoa já vê em Treinamentos", async () => {
    const de = async (ator: Ator, nome: string) =>
      (await listarPessoas(ator)).itens.find((p) => p.nome === nome)
        ?.treinamento;
    expect(await de(dono, "José da Sede")).toEqual({
      situacao: "vencido",
      venceEm: venceu,
    });
    expect((await de(dono, "Bia do Anexo"))?.situacao).toBe("em_dia");
    expect(await de(dono, "Caio sem cargo")).toEqual({
      situacao: null,
      venceEm: null,
    });
    expect(await de(dono, "Convidada")).toBeNull();
    expect(await de(chefeDaSede, "José da Sede")).toEqual({
      situacao: "vencido",
      venceEm: venceu,
    });
    // Quem dá cargo vê a lista inteira, mas não vê a brigada: nenhuma validade
    // além da própria, e a aba fica vazia para ele.
    expect(await de(atribuidor, "José da Sede")).toBeNull();
    expect(await de(atribuidor, "Quem dá cargo")).not.toBeNull();
    expect((await listarPessoas(atribuidor)).abas.treinamento).toBe(0);
    // Nunca mais do que a tela de Treinamentos já diz a cada um.
    for (const ator of [dono, chefeDaSede, atribuidor]) {
      const vistos = new Set(
        (await situacaoDasPessoas(ator)).map((p) => p.membroId),
      );
      for (const p of (await listarPessoas(ator)).itens) {
        if (p.treinamento) expect(vistos.has(p.id)).toBe(true);
      }
    }
  });

  it("filtra por nome, lugar e cargo, e as abas acompanham", async () => {
    const nomes = async (filtros: Parameters<typeof listarPessoas>[1]) =>
      (await listarPessoas(dono, filtros)).itens.map((p) => p.nome);
    // Sem acento e sem caixa.
    expect(await nomes({ busca: "JOSE" })).toEqual(["José da Sede"]);
    expect(await nomes({ busca: "j" })).toHaveLength(8);
    // O e-mail não se busca.
    expect(await nomes({ busca: "exemplo.test" })).toEqual([]);
    expect(await nomes({ busca: "@" })).toHaveLength(8);
    expect(await nomes({ edificacaoId: anexo })).toEqual(["Bia do Anexo"]);
    expect((await nomes({ edificacaoId: sede })).sort()).toEqual([
      "Chefe da Sede",
      "Convidada",
      "José da Sede",
      "Só inspeciona",
    ]);
    expect(await nomes({ unidadeId })).toHaveLength(5);
    expect((await nomes({ cargoId: brigadista })).sort()).toEqual([
      "Bia do Anexo",
      "Convidada",
      "José da Sede",
      "Só inspeciona",
    ]);
    // Id torto é ignorado; id de outra empresa não acha ninguém.
    expect(await nomes({ edificacaoId: "torto" })).toHaveLength(8);
    expect(await nomes({ edificacaoId: randomUUID() })).toEqual([]);
    const daSede = await listarPessoas(dono, { edificacaoId: sede });
    expect(daSede.abas).toEqual({
      todas: 4,
      brigada: 3,
      treinamento: 1,
      convite: 1,
    });
  });

  it("fatia por página, na ordem do nome", async () => {
    const tudo = (await listarPessoas(dono)).itens.map((p) => p.nome);
    const pagina = (n: number) =>
      listarPessoas(dono, { pagina: n }, { porPagina: 3 });
    const [p0, p1, p2, p3] = await Promise.all([0, 1, 2, 3].map(pagina));
    expect(p0.itens.map((p) => p.nome)).toEqual(tudo.slice(0, 3));
    expect(p1.itens.map((p) => p.nome)).toEqual(tudo.slice(3, 6));
    expect(p2.itens.map((p) => p.nome)).toEqual(tudo.slice(6, 8));
    expect([p0.temMais, p1.temMais, p2.temMais]).toEqual([true, true, false]);
    expect(p0.total).toBe(8);
    expect(p3.itens).toEqual([]);
    // Página torta vira a primeira.
    expect(
      (await listarPessoas(dono, { pagina: -5 }, { porPagina: 3 })).itens,
    ).toEqual(p0.itens);
  });
});
