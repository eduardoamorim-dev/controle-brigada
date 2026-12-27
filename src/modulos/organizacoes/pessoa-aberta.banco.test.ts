import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "./cargos";
import { convidar } from "./convites";
import { listarPessoas } from "./lista-de-pessoas";
import { listarEquipe } from "./pessoas";
import type { Ator } from "./pode";
import { atribuicaoCargo, membro } from "./schema";
import { carregarContextoDaEmpresa, criarOrganizacao } from "./servico";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// A janela da pessoa tem link: `/pessoas?pessoa=<id>`. Se a pessoa não está na
// página que se vê, a tela precisa da LINHA dela. `listarPessoas` a devolve em
// `aberta`, e a regra é uma só: é a linha que a mesma pessoa receberia em
// `itens`, e só de quem ela já vê na lista.

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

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
  return { ator, unidadeId: (await estruturaDaEmpresa(ator))[0].id };
}

const novoCargo = async (dono: Ator, permissoes: string[]) =>
  (
    await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    )
  ).id;

async function pessoa(
  dono: Ator,
  nome: string,
  cargoId: string,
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
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId,
      edificacaoId,
    });
  });
  return atorDe(conta.id);
}

let dono: Ator;
let unidadeId: string;
let sede: string;
let anexo: string;
let zeca: Ator;
let bia: Ator;
let chefeDaSede: Ator;
let outra: Ator;

const aberta = async (
  ator: Ator,
  id: unknown,
  filtros: Parameters<typeof listarPessoas>[1] = {},
) =>
  (await listarPessoas(ator, filtros, { pessoa: id as string, porPagina: 2 }))
    .aberta;

beforeAll(async () => {
  ({ ator: dono, unidadeId } = await novaEmpresa("Aberta A"));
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
  const brig = await novoCargo(dono, ["rondas.inspecionar"]);
  // O nome o põe na última página.
  zeca = await pessoa(dono, "Zeca da Sede", brig, unidadeId, sede);
  bia = await pessoa(dono, "Bia do Anexo", brig, unidadeId, anexo);
  await pessoa(dono, "Ana da Sede", brig, unidadeId, sede);
  chefeDaSede = await pessoa(
    dono,
    "Chefe da Sede",
    await novoCargo(dono, ["brigada.ver"]),
    unidadeId,
    sede,
  );
  await convidar(
    dono,
    { nome: "Convidada", email: emailAleatorio(), cargoId: brig },
    ip,
  );
  await aguardarEnvios();
  ({ ator: outra } = await novaEmpresa("Aberta B"));
}, 180_000);

describe("listarPessoas, a pessoa aberta pelo endereço", () => {
  it("sem pedir, não vem", async () => {
    expect((await listarPessoas(dono)).aberta).toBeNull();
  });

  it("devolve a linha de quem está fora da página e fora dos filtros, igual à da lista", async () => {
    const pagina0 = await listarPessoas(
      dono,
      {},
      { pessoa: zeca.membroId, porPagina: 2 },
    );
    // Não está na página que se vê.
    expect(pagina0.itens.some((p) => p.id === zeca.membroId)).toBe(false);
    // A linha é a que viria em `itens`, com os mesmos campos.
    const inteira = (await listarPessoas(dono)).itens.find(
      (p) => p.id === zeca.membroId,
    );
    expect(inteira).toBeDefined();
    expect(pagina0.aberta).toEqual(inteira);
    // Filtro que a exclui não muda a linha, nem o resto do retorno.
    const comFiltro = await listarPessoas(
      dono,
      { busca: "Ana", situacao: "ativas", edificacaoId: sede },
      { pessoa: zeca.membroId },
    );
    expect(comFiltro.itens.map((p) => p.nome)).toEqual(["Ana da Sede"]);
    expect(comFiltro.aberta).toEqual(inteira);
    const semPedir = await listarPessoas(dono, {
      busca: "Ana",
      situacao: "ativas",
      edificacaoId: sede,
    });
    expect({ ...comFiltro, aberta: null }).toEqual(semPedir);
    // O id em maiúsculas é o mesmo id.
    expect(await aberta(dono, zeca.membroId.toUpperCase())).toEqual(inteira);
  });

  it("é a linha de quem pede: com o corte dele, não a do dono", async () => {
    const dela = (await listarEquipe(chefeDaSede)).find(
      (p) => p.id === zeca.membroId,
    );
    const linha = await aberta(chefeDaSede, zeca.membroId);
    expect(linha).toMatchObject({ ...dela });
    // Quem só vê a brigada não recebe e-mail nem pode mexer.
    expect(linha?.email).toBeNull();
    expect(linha?.ultimoMaster).toBe(false);
    expect((await aberta(dono, zeca.membroId))?.email).not.toBeNull();
  });

  it("quem não se vê na lista, não existe ou é de outra empresa dá null, igual", async () => {
    // A Bia é do Anexo: a chefe da Sede não a vê na lista.
    expect(
      (await listarEquipe(chefeDaSede)).some((p) => p.id === bia.membroId),
    ).toBe(false);
    expect(await aberta(chefeDaSede, bia.membroId)).toBeNull();
    expect(await aberta(dono, randomUUID())).toBeNull();
    expect(await aberta(dono, outra.membroId)).toBeNull();
    expect(await aberta(outra, zeca.membroId)).toBeNull();
    for (const torto of ["x", "", "../..", 7, {}, null, undefined]) {
      expect(await aberta(dono, torto)).toBeNull();
    }
  });

  it("convite não abre janela de pessoa", async () => {
    const convite = (await listarEquipe(dono)).find(
      (p) => p.tipo === "convite",
    );
    expect(convite).toBeDefined();
    expect(await aberta(dono, convite?.id)).toBeNull();
  });

  it("quem não abre Pessoas continua recusado, com ou sem pessoa pedida", async () => {
    await expect(
      listarPessoas(zeca, {}, { pessoa: zeca.membroId }),
    ).rejects.toThrow();
  });

  it("não grava auditoria: é dado de lista, não a ficha", async () => {
    const antes = (await listarAuditoria(dono, {})).itens.length;
    await aberta(dono, zeca.membroId);
    await aberta(dono, bia.membroId);
    expect((await listarAuditoria(dono, {})).itens.length).toBe(antes);
  });
});
