import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import {
  hojeEmBrasilia,
  somarDias,
  somarMeses,
} from "@/modulos/equipamentos/regras";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  edificacao,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { painel } from "@/modulos/painel/consulta";
import { oQueVence, tiposDeTreinamento } from "@/modulos/treinamentos/consulta";
import * as op from "@/modulos/treinamentos/operacoes";
import {
  contarAlertas,
  type FiltrosDeAlertas,
  listarAlertas,
  temAlertas,
} from "./consulta";

vi.mock("server-only", () => ({}));

// Sem limpar no fim: o banco da rodada é apagado inteiro.
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();
const haUmAno = somarMeses(hoje, -12);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto.ator;
}

const conta = async () =>
  (await criarContaConfirmada(emailAleatorio(), "senha-bem-longa")).id;

let dono: Ator;
let matriz: string;
let sede: string;
let anexo: string;
let cursos: { id: string; nome: string }[];
let ana: Ator;
let bia: Ator;
let chefeDaSede: Ator;
let instrutora: Ator;
let soCuida: Ator;
let turmaNoAnexo: string;

async function pessoa(nome: string, permissoes: string[], predio?: string) {
  const { id: cargoId } = await criarCargo(
    dono,
    {
      nome: `Cargo ${randomUUID().slice(0, 8)}`,
      descricao: "",
      permissoes: permissoes.length > 0 ? permissoes : ["rondas.inspecionar"],
    },
    ip,
  );
  const usuarioId = await conta();
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId, nome })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: predio ? matriz : null,
      edificacaoId: predio ?? null,
    });
  });
  return atorDe(usuarioId);
}

/** Uma turma fechada, com todos presentes. */
async function feito(
  data: string,
  quem: Ator[],
  mais: Partial<op.DadosDoTreinamento> = {},
) {
  const { id } = await op.criarTreinamento(
    dono,
    {
      chave: randomUUID(),
      tipoId: cursos[0].id,
      data,
      cargaHoraria: 4,
      instrutorNome: "Bombeiro de fora",
      participantes: quem.map((p) => p.membroId),
      ...mais,
    },
    ip,
  );
  await op.marcarPresenca(
    dono,
    { id, membroIds: quem.map((p) => p.membroId), presenca: "presente" },
    ip,
  );
  await op.fecharTreinamento(dono, { id }, ip);
  return id;
}

const linhas = async (ator: Ator, filtros: FiltrosDeAlertas = {}) =>
  (await listarAlertas(ator, filtros)).itens.map((a) =>
    a.linha === "treinamento"
      ? `${a.pessoa}:${a.curso}:${a.vencido ? "vencido" : "breve"}`
      : a.linha,
  );

beforeAll(async () => {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Alertas de treinamento",
    nomeDaUnidade: "Matriz",
    ip,
  });
  dono = await atorDe(usuarioId);
  [{ id: matriz }] = await comContexto(dono, (tx) => tx.select().from(unidade));
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        dono,
        { unidadeId: matriz, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  sede = await predio("Sede");
  anexo = await predio("Anexo");
  cursos = await tiposDeTreinamento(dono);
  ana = await pessoa("Ana", [], sede);
  bia = await pessoa("Bia", [], anexo);
  chefeDaSede = await pessoa(
    "Chefe da Sede",
    ["brigada.ver", "brigada.treinamentos"],
    sede,
  );
  instrutora = await pessoa("Instrutora", [
    "brigada.ver",
    "brigada.treinamentos",
  ]);
  soCuida = await pessoa("Só cuida", ["brigada.treinamentos"]);
  // Ana venceu há 5 dias, numa turma do Anexo; Bia vence em 10, na Sede.
  turmaNoAnexo = await feito(somarDias(haUmAno, -5), [ana], {
    edificacaoId: anexo,
  });
  await feito(somarDias(haUmAno, 10), [bia], { edificacaoId: sede });
  // Em dia e sem validade não são alerta.
  await feito(hoje, [ana], { tipoId: cursos[1].id });
  // Sem cobrar AVCB: aqui se testam os certificados.
  await comContexto(dono, (tx) =>
    tx.update(edificacao).set({ avcbDispensadoEm: new Date() }),
  );
}, 120_000);

describe("treinamento nos alertas", () => {
  it("quem só cuida de treinamentos entra, e só vê certificados", async () => {
    expect(temAlertas(instrutora)).toBe(true);
    const r = await listarAlertas(instrutora);
    expect(r.itens.map((a) => a.linha)).toEqual(["treinamento", "treinamento"]);
    const [vencido, breve] = r.itens;
    expect(vencido).toMatchObject({
      linha: "treinamento",
      assunto: "treinamentos",
      grupo: "passou",
      curso: cursos[0].nome,
      venceEm: somarDias(hoje, -5),
      vencido: true,
    });
    expect(breve).toMatchObject({
      grupo: "proximos",
      venceEm: somarDias(hoje, 10),
      vencido: false,
    });
    expect(r.numeros).toEqual({
      vencidos: 1,
      atrasados: 0,
      proximos: 1,
      justificativasEsperando: 0,
      problemasSemDecisao: 0,
      gravesNoPrazo: 0,
    });
    expect(r.abas).toEqual({ todos: 2, passou: 1, proximos: 1, sem_data: 0 });
    expect(r.grupos).toMatchObject({ passou: 1, proximos: 1, resposta: 0 });
    expect([r.total, r.temMais]).toEqual([2, false]);
    // O nome interno não vai duas vezes ao navegador.
    expect(vencido).not.toHaveProperty("nome");
    // O Painel dela continua de pé, com as fontes de equipamento vazias.
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    await painel(instrutora);
    expect(erros).not.toHaveBeenCalled();
    erros.mockRestore();
  });

  it("sem permissão nenhuma dessas, não entra", async () => {
    expect(temAlertas(ana)).toBe(false);
    await expect(listarAlertas(ana)).rejects.toThrow("permissão");
    expect(await contarAlertas(ana)).toBeNull();
  });

  it("o nome é só de quem a pessoa vê: a mesma lista do Painel", async () => {
    // Sem `brigada.ver`, quem cuida não vê o nome de ninguém: lista vazia.
    expect(await linhas(soCuida)).toEqual([]);
    for (const quem of [dono, instrutora, chefeDaSede, soCuida]) {
      const { numeros: n } = await listarAlertas(quem);
      expect(await contarAlertas(quem), quem.membroId).toBe(
        Object.values(n).reduce((a, b) => a + b, 0),
      );
      const doPainel = (await oQueVence(quem)).map(
        (v) => `${v.nome}:${v.tipo}:${v.situacao}`,
      );
      expect(
        await linhas(quem, { assunto: "treinamentos" }),
        quem.membroId,
      ).toEqual(doPainel);
    }
    // O chefe da Sede não acompanha a Bia, que é do Anexo.
    expect(await linhas(chefeDaSede)).toEqual([
      `Ana:${cursos[0].nome}:vencido`,
    ]);
  });

  it("o lugar da turma só vai a quem pode abri-la", async () => {
    const daAna = async (quem: Ator) => {
      const { itens } = await listarAlertas(quem, { busca: "ana" });
      const [a] = itens;
      if (a?.linha !== "treinamento") throw new Error("sem a linha");
      return [a.treinamentoId, a.endereco];
    };
    expect(await daAna(dono)).toEqual([
      turmaNoAnexo,
      { unidade: "Matriz", edificacao: "Anexo", caminho: [] },
    ]);
    // A turma foi no Anexo, que o chefe da Sede não lê.
    expect(await daAna(chefeDaSede)).toEqual([null, null]);
  });

  it("filtros: lugar pelo cargo da pessoa, tipo de equipamento tira, busca acha", async () => {
    const com = (f: FiltrosDeAlertas) => linhas(dono, f);
    const ana = `Ana:${cursos[0].nome}:vencido`;
    const bia = `Bia:${cursos[0].nome}:breve`;
    expect(await com({ assunto: "treinamentos" })).toEqual([ana, bia]);
    // A Ana é da Sede, embora a turma dela tenha sido no Anexo.
    expect(await com({ edificacaoId: sede })).toEqual([ana]);
    expect(await com({ edificacaoId: anexo })).toEqual([bia]);
    expect(await com({ unidadeId: matriz })).toEqual([ana, bia]);
    expect(await com({ unidadeId: randomUUID() })).toEqual([]);
    expect(await com({ tipo: "extintor" })).toEqual([]);
    // Também com a unidade junto: o tipo de equipamento tira o certificado.
    expect(await com({ tipo: "extintor", unidadeId: matriz })).toEqual([]);
    expect(await com({ quando: "passou" })).toEqual([ana]);
    expect(await com({ quando: "proximos" })).toEqual([bia]);
    expect(await com({ quando: "sem_data" })).toEqual([]);
    expect(await com({ busca: "bia" })).toEqual([bia]);
    expect(await com({ busca: cursos[0].nome.slice(0, 6) })).toEqual([
      ana,
      bia,
    ]);
    expect(await com({ assunto: "prazos" })).toEqual([]);
    // As abas não mudam com o filtro da barra; os números, sim.
    const r = await listarAlertas(dono, { edificacaoId: anexo });
    expect(r.abas.todos).toBe(2);
    expect(r.numeros).toEqual({
      vencidos: 0,
      atrasados: 0,
      proximos: 1,
      justificativasEsperando: 0,
      problemasSemDecisao: 0,
      gravesNoPrazo: 0,
    });
  });

  it("junto dos equipamentos: cada um no seu grupo, e o tipo tira só os certificados", async () => {
    const [terreo] = await comContexto(dono, (tx) => tx.select().from(local));
    await adicionarEquipamentos(
      dono,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 1,
        codigo: "EXT-1",
        localId: terreo.id,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    );
    const todas = await linhas(dono);
    expect(todas).toContain("prazo");
    expect(todas.filter((l) => l !== "prazo")).toHaveLength(2);
    expect(await linhas(dono, { tipo: "extintor" })).toEqual(["prazo"]);
    expect(await linhas(dono, { assunto: "prazos" })).toEqual(["prazo"]);
    // Outra empresa não vê nada disto.
    const usuarioId = await conta();
    await criarOrganizacao({
      usuarioId,
      nomeDaEmpresa: "Vizinha",
      nomeDaUnidade: "Matriz",
      ip,
    });
    expect(await linhas(await atorDe(usuarioId))).toEqual([]);
  });
});
