import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, isNotNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import {
  enviarParaManutencao,
  retirarDeUso,
} from "@/modulos/equipamentos/operacoes";
import { hojeEmBrasilia, somarMeses } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { avisosNaoLidos } from "@/modulos/mural/consulta";
import * as mural from "@/modulos/mural/operacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as consulta from "@/modulos/rondas/consulta";
import { enviarFoto } from "@/modulos/rondas/fotos";
import {
  type PedidoDeInspecao,
  salvarInspecao,
} from "@/modulos/rondas/inspecao";
import * as justificativas from "@/modulos/rondas/justificativas";
import * as ncs from "@/modulos/rondas/ncs";
import * as planejamento from "@/modulos/rondas/planejamento";
import { ronda } from "@/modulos/rondas/schema";
import { contadoresDoMenu } from "./menu";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock("@/modulos/armazenamento/armazenamento", async (original) => {
  const real =
    await original<typeof import("@/modulos/armazenamento/armazenamento")>();
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const pasta = mkdtempSync(`${tmpdir()}/fotos-`);
  return { ...real, armazenamento: () => real.emDisco(pasta) };
});

// Os contadores do menu contam no banco o que as telas montam linha a linha. A
// prova é comparar, a cada passo e para cada pessoa, com o que a tela de
// Rondas, a de Não-conformidades e o Mural já dizem a ela.

// O meio do mês, como no teste do Painel: a ronda não muda de situação nos
// últimos dias. Só o relógio do código; o do banco é o de verdade.
const AGORA = new Date();
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(
    new Date(Date.UTC(AGORA.getUTCFullYear(), AGORA.getUTCMonth(), 15, 15)),
  );
});
afterAll(() => vi.useRealTimers());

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

async function novoPredio(ator: Ator, unidadeId: string, nome: string) {
  const { id } = await criarEdificacao(
    ator,
    { unidadeId, nome, pavimentos: ["Térreo"] },
    ip,
  );
  const [terreo] = await comContexto(ator, (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, id)),
  );
  return { id, terreo: terreo.id };
}

const cadastrar = async (
  ator: Ator,
  localId: string,
  codigo: string,
  tipo: "extintor" | "sinalizacao" | "alarme" = "extintor",
) =>
  (
    await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo,
        quantidade: 1,
        codigo,
        localId,
        atributos:
          tipo === "extintor"
            ? { agente: "po_abc", carga: "6" }
            : tipo === "alarme"
              ? { tipo: "fumaca" }
              : { categoria: "orientacao" },
      },
      ip,
    )
  ).ids[0];

async function pessoa(
  dono: Ator,
  permissoes: string[],
  unidadeId: string,
  edificacaoId: string,
) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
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

/** Um JPEG mínimo. */
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 10, 0, 10, 1, 1, 0x11, 0, 0xff, 0xda, 0,
  2, 0x12, 0xff, 0xd9,
]);
const tirarFoto = async (ator: Ator, equipamentoId: string) =>
  (await enviarFoto(ator, { equipamentoId, dados: JPEG, daGaleria: false })).id;

/** Todas conformes; com `comFalha`, o primeiro item crítico reprova. */
async function inspecionar(
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
  comFalha = false,
) {
  const tela = await consulta.telaDeInspecao(ator, rondaId, equipamentoId);
  if (!tela) throw new Error("sem tela");
  // Item crítico reprovado vira não-conformidade sozinho.
  const critico = tela.itens.find((i) => i.critico);
  if (comFalha && !critico) throw new Error("sem item crítico");
  const ruins = comFalha && critico ? [critico.id] : [];
  const respostas: PedidoDeInspecao["respostas"] = [];
  for (const item of tela.itens) {
    respostas.push(
      ruins.includes(item.id)
        ? {
            itemId: item.id,
            resposta: "nao_conforme",
            fotoIds: [await tirarFoto(ator, equipamentoId)],
          }
        : { itemId: item.id, resposta: "conforme" },
    );
  }
  await salvarInspecao(
    ator,
    {
      id: randomUUID(),
      rondaId,
      equipamentoId,
      checklistVersao: tela.checklistVersao,
      comecouEm: new Date().toISOString(),
      aberta: "lista",
      respostas,
    },
    ip,
  );
}

async function semAcesso(ator: Ator, rondaId: string, equipamentoId: string) {
  const id = randomUUID();
  await justificativas.registrarSemAcesso(
    ator,
    {
      id,
      rondaId,
      equipamentoId,
      motivo: "porta_trancada",
      fotoIds: [await tirarFoto(ator, equipamentoId)],
    },
    ip,
  );
  return id;
}

/** O que as telas de hoje dizem à mesma pessoa. */
async function pelasTelas(ator: Ator) {
  const veRondas = pode(ator, "rondas.ver");
  const veNcs = pode(ator, "nao_conformidades.ver");
  const rondas = veRondas ? (await consulta.listarRondas(ator)).rondas : null;
  const ncs = veNcs
    ? (await consulta.listarNaoConformidades(ator)).numeros
    : null;
  return {
    // Sem ronda à vista, o menu não mostra selo.
    rondas: rondas?.length
      ? {
          total: rondas.length,
          concluidas: rondas.filter((r) => r.situacao === "concluida").length,
        }
      : null,
    ncsAbertas: ncs && ncs.abertas + ncs.emAtendimento,
    avisosPorLer: (await avisosNaoLidos(ator)).total,
  };
}

let dono: Ator;
let unidadeId: string;
let sede: { id: string; terreo: string };
let anexo: { id: string; terreo: string };
let ext: string[];
let placa: string;
let doAnexo: Ator;
let daSede: Ator;
let semNada: Ator;
let outra: Ator;
let extintores: string;
let quem: Ator[];

const confere = async () => {
  for (const ator of quem) {
    expect(await contadoresDoMenu(ator)).toEqual(await pelasTelas(ator));
  }
};

beforeAll(async () => {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Menu A",
    nomeDaUnidade: "Matriz",
    ip,
  });
  dono = await atorDe(conta.id);
  unidadeId = (await estruturaDaEmpresa(dono))[0].id;
  sede = await novoPredio(dono, unidadeId, "Sede");
  anexo = await novoPredio(dono, unidadeId, "Anexo");
  ext = [
    await cadastrar(dono, sede.terreo, "EXT-001"),
    await cadastrar(dono, sede.terreo, "EXT-002"),
    await cadastrar(dono, anexo.terreo, "EXT-003"),
  ];
  // Uma segunda ronda, de outro tipo, só com equipamento da Sede.
  placa = await cadastrar(dono, sede.terreo, "SIN-001", "sinalizacao");
  await planejamento.criarProgramacoes(
    dono,
    {
      tipos: ["extintor", "sinalizacao"],
      unidadeId,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  const ver = ["rondas.ver", "nao_conformidades.ver"];
  doAnexo = await pessoa(dono, ver, unidadeId, anexo.id);
  daSede = await pessoa(dono, ["rondas.ver"], unidadeId, sede.id);
  semNada = await pessoa(dono, ["equipamentos.ver"], unidadeId, sede.id);

  const conta2 = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta2.id);
  await criarOrganizacao({
    usuarioId: conta2.id,
    nomeDaEmpresa: "Menu B",
    nomeDaUnidade: "Matriz",
    ip,
  });
  outra = await atorDe(conta2.id);

  quem = [dono, doAnexo, daSede, semNada, outra];
  const { rondas } = await consulta.listarRondas(dono);
  extintores = rondas.find((r) => r.tipo === "extintor")?.id ?? "";
}, 120_000);

describe("contadoresDoMenu", () => {
  it("começa com as rondas do mês que cada um vê, nenhuma concluída", async () => {
    expect(await contadoresDoMenu(dono)).toEqual({
      rondas: { concluidas: 0, total: 2 },
      ncsAbertas: 0,
      avisosPorLer: 0,
    });
    // Quem vê só o Anexo não vê a ronda de sinalização, que não tem nada lá.
    expect((await contadoresDoMenu(doAnexo)).rondas).toEqual({
      concluidas: 0,
      total: 1,
    });
    await confere();
  });

  it("sem a permissão vem null, e não zero", async () => {
    expect(await contadoresDoMenu(semNada)).toEqual({
      rondas: null,
      ncsAbertas: null,
      avisosPorLer: 0,
    });
    expect((await contadoresDoMenu(daSede)).ncsAbertas).toBeNull();
  });

  it("a outra empresa não conta nada desta, e sem ronda no mês não há selo", async () => {
    expect(await contadoresDoMenu(outra)).toEqual({
      rondas: null,
      ncsAbertas: 0,
      avisosPorLer: 0,
    });
  });

  it("acompanha a ronda passo a passo, igual à tela de Rondas", async () => {
    // Uma inspeção com item crítico: resolve o equipamento e abre uma NC.
    await inspecionar(dono, extintores, ext[0], true);
    await confere();
    expect((await contadoresDoMenu(dono)).ncsAbertas).toBe(1);
    // A NC é da Sede: quem só vê o Anexo não a conta.
    expect((await contadoresDoMenu(doAnexo)).ncsAbertas).toBe(0);

    // O único do Anexo, inspecionado: para quem só vê o Anexo, a ronda de
    // extintores está concluída; para o dono, ainda falta um da Sede.
    await inspecionar(dono, extintores, ext[2]);
    expect((await contadoresDoMenu(doAnexo)).rondas).toEqual({
      concluidas: 1,
      total: 1,
    });
    expect((await contadoresDoMenu(dono)).rondas).toEqual({
      concluidas: 0,
      total: 2,
    });
    await confere();

    // Justificativa sem resposta não resolve; aceita, resolve.
    const justificativa = await semAcesso(dono, extintores, ext[1]);
    await confere();
    expect((await contadoresDoMenu(dono)).rondas).toMatchObject({
      concluidas: 0,
    });
    await justificativas.responderJustificativa(
      dono,
      { id: justificativa, aceitar: true },
      ip,
    );
    expect((await contadoresDoMenu(dono)).rondas).toMatchObject({
      concluidas: 1,
    });
    await confere();
  }, 120_000);

  it("equipamento em manutenção sai da conta da ronda", async () => {
    // A ronda de sinalização só tem a placa: em manutenção, fica sem nada a
    // fazer e não é "concluída".
    await enviarParaManutencao(dono, placa, { versao: 1 }, ip);
    await confere();
    expect((await contadoresDoMenu(dono)).rondas).toEqual({
      concluidas: 1,
      total: 2,
    });
  });

  it("conta os avisos por ler como o Mural", async () => {
    const { id } = await mural.criarAviso(
      dono,
      {
        chave: randomUUID(),
        titulo: "Simulado",
        texto: "Sexta, 10h.",
        prioridade: "normal",
        valeDe: hojeEmBrasilia(),
      },
      ip,
    );
    await confere();
    expect((await contadoresDoMenu(daSede)).avisosPorLer).toBe(1);
    expect((await contadoresDoMenu(outra)).avisosPorLer).toBe(0);
    await mural.marcarComoLido(daSede, { id, versao: 1 }, ip);
    expect((await contadoresDoMenu(daSede)).avisosPorLer).toBe(0);
    await confere();
  });

  it("ronda fechada de mês anterior não entra, nem para quem vê dois prédios", async () => {
    // Duas concessões de rondas.ver, uma por prédio: o corte vira um "ou".
    const doisPredios = await pessoa(dono, ["rondas.ver"], unidadeId, sede.id);
    await comContexto(dono, async (tx) => {
      const [dela] = await tx
        .select()
        .from(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, doisPredios.membroId));
      await tx.insert(atribuicaoCargo).values({
        organizacaoId: dela.organizacaoId,
        membroId: dela.membroId,
        cargoId: dela.cargoId,
        unidadeId,
        edificacaoId: anexo.id,
      });
    });
    const comOsDois = await atorDe(doisPredios.usuarioId);
    expect(
      comOsDois.concessoes.filter((c) => c.permissao === "rondas.ver"),
    ).toHaveLength(2);
    expect(await contadoresDoMenu(comOsDois)).toEqual(
      await pelasTelas(comOsDois),
    );

    // O mês vira: as duas rondas de antes fecham e nascem as do mês novo.
    vi.setSystemTime(
      new Date(
        Date.UTC(AGORA.getUTCFullYear(), AGORA.getUTCMonth() + 1, 15, 15),
      ),
    );
    const { rondas } = await consulta.listarRondas(dono);
    expect(rondas.every((r) => r.aberta)).toBe(true);
    const fechadas = await comContexto(dono, (tx) =>
      tx.select().from(ronda).where(isNotNull(ronda.fechadaEm)),
    );
    expect(fechadas.length).toBeGreaterThan(0);
    for (const ator of [comOsDois, dono, doAnexo, daSede]) {
      expect(await contadoresDoMenu(ator)).toEqual(await pelasTelas(ator));
    }
    // Só as do mês novo: nenhuma concluída ainda.
    expect((await contadoresDoMenu(comOsDois)).rondas).toMatchObject({
      concluidas: 0,
    });

    // Ronda fechada dentro do mês corrente: o relógio volta ao mês que já
    // fechou. A conta sai da lista guardada, e a de extintores, que fechou
    // inteira, continua concluída.
    vi.setSystemTime(
      new Date(Date.UTC(AGORA.getUTCFullYear(), AGORA.getUTCMonth(), 15, 15)),
    );
    const doMes = (await consulta.listarRondas(dono)).rondas;
    expect(doMes.length).toBeGreaterThan(0);
    expect(doMes.every((r) => !r.aberta)).toBe(true);
    for (const ator of [comOsDois, dono, doAnexo, daSede]) {
      expect(await contadoresDoMenu(ator)).toEqual(await pelasTelas(ator));
    }
    expect((await contadoresDoMenu(comOsDois)).rondas).toMatchObject({
      concluidas: 1,
    });
  }, 120_000);
});

// O que a revisão da T-131c achou sem teste: a regra estava certa, mas trocá-la
// não derrubava teste nenhum. Empresa própria, com a programação de extintores
// só na Sede, para cada caso mexer num número só.
describe("contadoresDoMenu, bordas da conta das rondas", () => {
  let ator: Ator;
  let unidade: string;
  let aSede: { id: string; terreo: string };
  let oAnexo: { id: string; terreo: string };
  let e1: string;
  let e2: string;
  let e3: string;
  let fora: string;
  let p1: string;
  let p2: string;
  let rondaExt: string;
  let rondaSin: string;
  let soAnexo: Ator;

  const rondas = async (quem: Ator) => (await contadoresDoMenu(quem)).rondas;
  const igualATela = async () => {
    for (const quem of [ator, soAnexo]) {
      expect(await contadoresDoMenu(quem)).toEqual(await pelasTelas(quem));
    }
  };

  beforeAll(async () => {
    const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
    usuarios.push(conta.id);
    await criarOrganizacao({
      usuarioId: conta.id,
      nomeDaEmpresa: "Menu C",
      nomeDaUnidade: "Matriz",
      ip,
    });
    ator = await atorDe(conta.id);
    unidade = (await estruturaDaEmpresa(ator))[0].id;
    aSede = await novoPredio(ator, unidade, "Sede");
    oAnexo = await novoPredio(ator, unidade, "Anexo");
    e1 = await cadastrar(ator, aSede.terreo, "EXT-001");
    e2 = await cadastrar(ator, aSede.terreo, "EXT-002");
    e3 = await cadastrar(ator, aSede.terreo, "EXT-003");
    // Extintor do Anexo: a programação de extintores não cobre o Anexo.
    fora = await cadastrar(ator, oAnexo.terreo, "EXT-004");
    p1 = await cadastrar(ator, aSede.terreo, "SIN-001", "sinalizacao");
    p2 = await cadastrar(ator, aSede.terreo, "SIN-002", "sinalizacao");
    await planejamento.criarProgramacoes(
      ator,
      {
        tipos: ["extintor"],
        unidadeId: unidade,
        edificacaoIds: [aSede.id],
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    await planejamento.criarProgramacoes(
      ator,
      {
        tipos: ["sinalizacao"],
        unidadeId: unidade,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    soAnexo = await pessoa(
      ator,
      ["rondas.ver", "nao_conformidades.ver"],
      unidade,
      oAnexo.id,
    );
    const lista = (await consulta.listarRondas(ator)).rondas;
    rondaExt = lista.find((r) => r.tipo === "extintor")?.id ?? "";
    rondaSin = lista.find((r) => r.tipo === "sinalizacao")?.id ?? "";
  }, 180_000);

  it("só entram os prédios da programação", async () => {
    // O extintor do Anexo existe, mas a ronda é só da Sede: quem só vê o Anexo
    // não tem ronda nenhuma à vista.
    expect(fora).not.toBe("");
    expect(await rondas(soAnexo)).toBeNull();
    expect(await rondas(ator)).toEqual({ concluidas: 0, total: 2 });
    await igualATela();
  });

  it("vale a última justificativa, não a primeira", async () => {
    await inspecionar(ator, rondaExt, e1);
    await inspecionar(ator, rondaExt, e2);
    // A primeira é recusada; a segunda, aceita. Vale a segunda.
    const primeira = await semAcesso(ator, rondaExt, e3);
    await justificativas.responderJustificativa(
      ator,
      { id: primeira, aceitar: false, recado: "Peça a chave na portaria." },
      ip,
    );
    expect(await rondas(ator)).toEqual({ concluidas: 0, total: 2 });
    await igualATela();
    const segunda = await semAcesso(ator, rondaExt, e3);
    await justificativas.responderJustificativa(
      ator,
      { id: segunda, aceitar: true },
      ip,
    );
    expect(await rondas(ator)).toEqual({ concluidas: 1, total: 2 });
    await igualATela();
  }, 120_000);

  it("em manutenção sem inspeção sai da conta, e a ronda conclui com o resto", async () => {
    await enviarParaManutencao(ator, p2, { versao: 1 }, ip);
    await inspecionar(ator, rondaSin, p1);
    // Com a placa em manutenção contando, a de sinalização não concluiria.
    expect(await rondas(ator)).toEqual({ concluidas: 2, total: 2 });
    await igualATela();
  });

  it("ronda cujo único equipamento foi retirado some do selo", async () => {
    // Uma família nova, com um equipamento só e ronda própria.
    const alarme = await cadastrar(ator, aSede.terreo, "ALA-001", "alarme");
    await planejamento.criarProgramacoes(
      ator,
      {
        tipos: ["alarme"],
        unidadeId: unidade,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    // Abrir Rondas cria a do mês para a programação nova.
    await consulta.listarRondas(ator);
    expect(await rondas(ator)).toEqual({ concluidas: 2, total: 3 });
    await igualATela();
    // Retirado o único equipamento, a ronda não tem mais nada à vista: sai do
    // selo. Se o retirado entrasse, ela ficaria no total, com zero, para sempre.
    await retirarDeUso(ator, alarme, { versao: 1, motivo: "condenado" }, ip);
    expect(await rondas(ator)).toEqual({ concluidas: 2, total: 2 });
    await igualATela();
  });

  it("ronda aberta de outro mês não entra: antes da virada, não há selo", async () => {
    // O mês seguinte, sem ninguém ter aberto Rondas: as rondas deste mês
    // continuam abertas no banco, e as do mês novo ainda não existem.
    const hoje = hojeEmBrasilia();
    const mesQueVem = somarMeses(`${hoje.slice(0, 7)}-15`, 1);
    expect(
      (await contadoresDoMenu(ator, mesQueVem, mesQueVem)).rondas,
    ).toBeNull();
    expect((await contadoresDoMenu(ator, hoje, hoje)).rondas).toEqual({
      concluidas: 2,
      total: 2,
    });
  });

  it("não-conformidade concluída deixa de contar", async () => {
    const outro = await cadastrar(ator, aSede.terreo, "EXT-006");
    await inspecionar(ator, rondaExt, outro, true);
    expect((await contadoresDoMenu(ator)).ncsAbertas).toBe(1);
    await igualATela();
    const { itens } = await consulta.listarNaoConformidades(ator);
    expect(itens).toHaveLength(1);
    await ncs.concluir(
      ator,
      {
        id: itens[0].id,
        // Recém-aberta pela inspeção, ninguém mexeu nela.
        versao: 1,
        conclusao: "resolvido",
        texto: "Lacre trocado.",
        fotoIds: [await tirarFoto(ator, outro)],
      },
      ip,
    );
    expect((await contadoresDoMenu(ator)).ncsAbertas).toBe(0);
    await igualATela();
  });
});
