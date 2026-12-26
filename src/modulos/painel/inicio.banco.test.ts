import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import {
  LINHAS_DO_PEDE_ATENCAO,
  listarAlertas,
  TETO_DO_PEDE_ATENCAO,
} from "@/modulos/alertas/consulta";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { listarEquipamentos } from "@/modulos/equipamentos/consulta";
import { retirarDeUso } from "@/modulos/equipamentos/operacoes";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import { prazo } from "@/modulos/equipamentos/schema";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { arquivarUnidade, criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { registrarDocumento } from "@/modulos/regularizacao/operacoes";
import { tiposDeTreinamento } from "@/modulos/treinamentos/consulta";
import * as treinos from "@/modulos/treinamentos/operacoes";
import { painel } from "./consulta";
import { MESES_DO_INICIO, porPredio, proximosMeses } from "./inicio";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// Os blocos novos do Início. A prova de "não muda quem vê o quê" é comparar com
// o que as telas de hoje já entregam à mesma pessoa.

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

let lote = 0;
const extintores = async (ator: Ator, localId: string, quantidade: number) =>
  (
    await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade,
        // Um lote por centena, para os códigos não se cruzarem na empresa.
        codigo: `EXT-${++lote}01`,
        localId,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    )
  ).ids;

/** Os dois prazos do extintor (recarga e teste hidrostático), na mão. */
const vence = (
  ator: Ator,
  equipamentoId: string,
  recarga: string | null,
  teste: string | null,
) =>
  comContexto(ator, async (tx) => {
    for (const [tipo, venceEm] of [
      ["recarga", recarga],
      ["teste_hidrostatico", teste],
    ] as const) {
      await tx
        .update(prazo)
        .set({ venceEm })
        .where(
          and(eq(prazo.equipamentoId, equipamentoId), eq(prazo.tipo, tipo)),
        );
    }
  });

async function pessoa(
  dono: Ator,
  permissoes: string[],
  unidadeId: string | null,
  edificacaoId: string | null,
  nome?: string,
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

const LONGE = somarDias(HOJE, 400);
const PERTO = somarDias(HOJE, 10);
const PASSOU = somarDias(HOJE, -10);

let dono: Ator;
let unidadeId: string;
let sede: { id: string; terreo: string };
let anexo: { id: string; terreo: string };
let daSede: string[];
let doAnexo: string[];
let outra: Awaited<ReturnType<typeof novaEmpresa>>;

beforeAll(async () => {
  ({ ator: dono, unidadeId } = await novaEmpresa("Início A"));
  sede = await novoPredio(dono, unidadeId, "Sede");
  anexo = await novoPredio(dono, unidadeId, "Anexo");
  daSede = await extintores(dono, sede.terreo, 3);
  doAnexo = await extintores(dono, anexo.terreo, 3);
  // Sede: um vencido, um em dia, um retirado (que não conta).
  await vence(dono, daSede[0], PASSOU, PASSOU);
  await vence(dono, daSede[1], LONGE, LONGE);
  await vence(dono, daSede[2], PASSOU, PASSOU);
  await retirarDeUso(dono, daSede[2], { versao: 1, motivo: "condenado" }, ip);
  // Anexo: um vencido E a vencer (conta só em vencido), um a vencer, um sem data.
  await vence(dono, doAnexo[0], PASSOU, PERTO);
  await vence(dono, doAnexo[1], PERTO, LONGE);
  await vence(dono, doAnexo[2], null, LONGE);
  // Sede com AVCB perto de vencer; o Anexo fica sem documento.
  await registrarDocumento(
    dono,
    {
      chave: randomUUID(),
      edificacaoId: sede.id,
      tipo: "avcb",
      numero: "123",
      venceEm: PERTO,
    },
    ip,
  );

  outra = await novaEmpresa("Início B");
  const la = await novoPredio(outra.ator, outra.unidadeId, "De outra");
  const [dela] = await extintores(outra.ator, la.terreo, 1);
  await vence(outra.ator, dela, PASSOU, PASSOU);
}, 120_000);

describe("porPredio", () => {
  it("dá uma linha por prédio, com os grupos que somam o total", async () => {
    const linhas = await porPredio(dono);
    expect(linhas.map((p) => p.nome).sort()).toEqual(["Anexo", "Sede"]);
    const daqui = (id: string) => linhas.find((p) => p.id === id);
    expect(daqui(sede.id)?.equipamentos).toEqual({
      total: 2,
      vencido: 1,
      breve: 0,
      sem_data: 0,
      em_dia: 1,
      sem_prazo: 0,
    });
    expect(daqui(anexo.id)?.equipamentos).toEqual({
      total: 3,
      vencido: 1,
      breve: 1,
      sem_data: 1,
      em_dia: 0,
      sem_prazo: 0,
    });
    expect(daqui(sede.id)?.regularizacao).toEqual({
      situacao: "breve",
      documento: { tipo: "avcb", numero: "123", venceEm: PERTO },
    });
    expect(daqui(anexo.id)?.regularizacao).toEqual({
      situacao: "sem_documento",
      documento: null,
    });
  });

  it("conta o mesmo que as abas da lista de equipamentos do prédio", async () => {
    const linhas = await porPredio(dono);
    for (const p of linhas) {
      const { grupos, total } = await listarEquipamentos(dono, null, {
        edificacaoId: p.id,
      });
      expect(p.equipamentos).toEqual({ total, ...grupos });
    }
  });

  it("quem só vê equipamentos de um prédio recebe só ele, sem regularização", async () => {
    const soSede = await pessoa(dono, ["equipamentos.ver"], unidadeId, sede.id);
    const linhas = await porPredio(soSede);
    expect(linhas.map((p) => p.nome)).toEqual(["Sede"]);
    expect(linhas[0].regularizacao).toBeNull();
    expect(linhas[0].equipamentos?.total).toBe(2);
  });

  it("quem só vê a regularização de um prédio recebe só ele, sem equipamentos", async () => {
    const soAnexo = await pessoa(
      dono,
      ["regularizacao.ver"],
      unidadeId,
      anexo.id,
    );
    const linhas = await porPredio(soAnexo);
    expect(linhas.map((p) => p.nome)).toEqual(["Anexo"]);
    expect(linhas[0].equipamentos).toBeNull();
    expect(linhas[0].regularizacao?.situacao).toBe("sem_documento");
  });

  it("quem não vê nem um nem outro não recebe prédio nenhum", async () => {
    const brigadista = await pessoa(
      dono,
      ["rondas.inspecionar"],
      unidadeId,
      sede.id,
    );
    expect(await porPredio(brigadista)).toEqual([]);
  });

  it("não mostra prédio de outra empresa, nem com a unidade dela pedida", async () => {
    const meus = new Set((await porPredio(dono)).map((p) => p.id));
    const dela = await porPredio(outra.ator);
    expect(dela.map((p) => p.nome)).toEqual(["De outra"]);
    expect(dela.some((p) => meus.has(p.id))).toBe(false);
    expect(await porPredio(dono, { unidadeId: outra.unidadeId })).toEqual([]);
  });

  it("prédio vazio vem zerado, e arquivado some", async () => {
    const vazio = await novoPredio(dono, unidadeId, "Vazio");
    const antes = (await porPredio(dono)).find((p) => p.id === vazio.id);
    expect(antes?.equipamentos?.total).toBe(0);
    await arquivarEdificacao(dono, vazio.id, true, ip);
    expect((await porPredio(dono)).some((p) => p.id === vazio.id)).toBe(false);
  });
});

describe("proximosMeses", () => {
  // Um dia fixo, perto da virada do ano: os prazos são postos em volta dele.
  const DIA = "2031-11-20";
  let ator: Ator;
  let unidade: string;
  let predioA: string;

  beforeAll(async () => {
    ({ ator, unidadeId: unidade } = await novaEmpresa("Início C"));
    const a = await novoPredio(ator, unidade, "Bloco A");
    const b = await novoPredio(ator, unidade, "Bloco B");
    predioA = a.id;
    const [a1, a2, a3] = await extintores(ator, a.terreo, 3);
    const [b1] = await extintores(ator, b.terreo, 1);
    // Antes de hoje no mês corrente (fora) e depois de hoje (dentro).
    await vence(ator, a1, "2031-11-10", "2031-11-25");
    // Dois prazos do mesmo equipamento em janeiro: conta dois.
    await vence(ator, a2, "2032-01-05", "2032-01-28");
    // O último dia da janela entra; o dia seguinte, não.
    await vence(ator, a3, "2032-04-30", "2032-05-01");
    await vence(ator, b1, "2032-01-15", null);
  }, 120_000);

  it("vem sempre com seis meses, atravessa o ano e conta prazos", async () => {
    expect(await proximosMeses(ator, {}, DIA)).toEqual([
      { mes: "2031-11", prazos: 1 },
      { mes: "2031-12", prazos: 0 },
      { mes: "2032-01", prazos: 3 },
      { mes: "2032-02", prazos: 0 },
      { mes: "2032-03", prazos: 0 },
      { mes: "2032-04", prazos: 1 },
    ]);
    expect(MESES_DO_INICIO).toBe(6);
  });

  it("aceita outro número de meses, com teto", async () => {
    expect(await proximosMeses(ator, { meses: 7 }, DIA)).toHaveLength(7);
    expect((await proximosMeses(ator, { meses: 7 }, DIA))?.at(-1)).toEqual({
      mes: "2032-05",
      prazos: 1,
    });
    expect(await proximosMeses(ator, { meses: 999 }, DIA)).toHaveLength(12);
    expect(await proximosMeses(ator, { meses: Number.NaN }, DIA)).toHaveLength(
      6,
    );
  });

  it("corta pelo que a pessoa vê e pela unidade pedida", async () => {
    const soA = await pessoa(ator, ["equipamentos.ver"], unidade, predioA);
    expect((await proximosMeses(soA, {}, DIA))?.[2].prazos).toBe(2);
    const deFora = await proximosMeses(ator, { unidadeId: unidadeId }, DIA);
    expect(deFora?.every((m) => m.prazos === 0)).toBe(true);
    // A outra empresa não vê os desta.
    const dela = await proximosMeses(outra.ator, {}, DIA);
    expect(dela?.every((m) => m.prazos === 0)).toBe(true);
  });

  it("devolve null a quem não vê equipamentos", async () => {
    const semVer = await pessoa(ator, ["regularizacao.ver"], unidade, predioA);
    expect(await proximosMeses(semVer, {}, DIA)).toBeNull();
  });
});

describe("pedeAtencao, pelo painel", () => {
  beforeAll(async () => {
    // Um certificado vencido, que o Painel não levanta sozinho.
    const ana = await pessoa(dono, ["rondas.inspecionar"], null, null, "Ana");
    const [curso] = await tiposDeTreinamento(dono);
    const { id } = await treinos.criarTreinamento(
      dono,
      {
        chave: randomUUID(),
        tipoId: curso.id,
        data: somarDias(HOJE, -500),
        cargaHoraria: 4,
        instrutorNome: "Bombeiro de fora",
        participantes: [ana.membroId],
      },
      ip,
    );
    await treinos.marcarPresenca(
      dono,
      { id, membroIds: [ana.membroId], presenca: "presente" },
      ip,
    );
    await treinos.fecharTreinamento(dono, { id }, ip);
  }, 120_000);

  it("sem pedir, o bloco não vem", async () => {
    expect((await painel(dono)).pedeAtencao).toBeNull();
  });

  it("traz as primeiras linhas da lista de Alertas e o mesmo total", async () => {
    const tudo = await listarAlertas(dono);
    expect(tudo.itens.some((a) => a.linha === "treinamento")).toBe(true);
    expect(tudo.itens.some((a) => a.linha === "sem_documento")).toBe(true);
    expect(tudo.total).toBeGreaterThan(3);
    const bloco = (await painel(dono, { atencao: 3 })).pedeAtencao;
    expect(bloco?.total).toBe(tudo.total);
    expect(bloco?.itens).toEqual(tudo.itens.slice(0, 3));
    const inteiro = (await painel(dono, { atencao: TETO_DO_PEDE_ATENCAO }))
      .pedeAtencao;
    expect(inteiro?.itens).toEqual(tudo.itens.slice(0, TETO_DO_PEDE_ATENCAO));
  });

  it("corta pela unidade como a lista de Alertas", async () => {
    const tudo = await listarAlertas(dono, { unidadeId });
    const bloco = (await painel(dono, { unidadeId, atencao: 20 })).pedeAtencao;
    expect(bloco?.total).toBe(tudo.total);
    expect(bloco?.itens).toEqual(tudo.itens.slice(0, 20));
  });

  it("quem vê um prédio só recebe o que a lista de Alertas já lhe dá", async () => {
    const soSede = await pessoa(dono, ["equipamentos.ver"], unidadeId, sede.id);
    const tudo = await listarAlertas(soSede);
    const bloco = (await painel(soSede, { atencao: 20 })).pedeAtencao;
    expect(bloco?.total).toBe(tudo.total);
    expect(bloco?.itens).toEqual(tudo.itens);
    expect(tudo.total).toBe(1);
  });

  it("prende o número de linhas entre 1 e o teto", async () => {
    const com = async (atencao: number) =>
      (await painel(dono, { atencao })).pedeAtencao?.itens.length;
    const total = (await listarAlertas(dono)).total;
    expect(await com(0)).toBe(Math.min(total, LINHAS_DO_PEDE_ATENCAO));
    expect(await com(-4)).toBe(1);
    expect(await com(10_000)).toBe(Math.min(total, TETO_DO_PEDE_ATENCAO));
  });

  it("quem não tem Alertas recebe null", async () => {
    const semNada = await pessoa(dono, ["brigada.ver"], unidadeId, sede.id);
    expect((await painel(semNada, { atencao: 5 })).pedeAtencao).toBeNull();
  });
});

// As bordas que a revisão da T-131a achou sem teste: a regra estava certa, mas
// trocá-la não derrubava teste nenhum.
describe("bordas dos blocos do Início", () => {
  const DIA = "2033-03-15";
  let ator: Ator;
  let matriz: string;
  let filial: string;

  beforeAll(async () => {
    ({ ator, unidadeId: matriz } = await novaEmpresa("Início D"));
    ({ id: filial } = await criarUnidade(ator, "Filial", ip));
    const a = await novoPredio(ator, matriz, "Bloco A");
    await novoPredio(ator, filial, "Bloco F");
    // 21 extintores vencidos: acima do teto, conte o alerta por prazo ou por
    // equipamento.
    for (const id of await extintores(ator, a.terreo, 21)) {
      await vence(ator, id, PASSOU, PASSOU);
    }
    // Para os Próximos meses, em volta de um dia fixo e longe dos de cima.
    const [hoje, retirado, inativo] = await extintores(ator, a.terreo, 3);
    // Vence hoje (entra) e venceu ontem (não entra).
    await vence(ator, hoje, DIA, "2033-03-14");
    // Retirado de uso, com prazos dentro da janela.
    await vence(ator, retirado, "2033-04-10", "2033-05-10");
    await retirarDeUso(ator, retirado, { versao: 1, motivo: "condenado" }, ip);
    // O retirado continua com os prazos ligados e datados: quem o tira da
    // conta é a situação dele, não o prazo.
    const doRetirado = await comContexto(ator, (tx) =>
      tx.select().from(prazo).where(eq(prazo.equipamentoId, retirado)),
    );
    expect(doRetirado.map((p) => [p.ativo, p.venceEm]).sort()).toEqual([
      [true, "2033-04-10"],
      [true, "2033-05-10"],
    ]);
    // Prazos desligados, com data dentro da janela.
    await vence(ator, inativo, "2033-04-20", "2033-06-20");
    await comContexto(ator, (tx) =>
      tx
        .update(prazo)
        .set({ ativo: false })
        .where(eq(prazo.equipamentoId, inativo)),
    );
    // Um certificado vencido de quem só tem cargo na Filial.
    const bia = await pessoa(ator, ["rondas.inspecionar"], filial, null, "Bia");
    const [curso] = await tiposDeTreinamento(ator);
    const { id } = await treinos.criarTreinamento(
      ator,
      {
        chave: randomUUID(),
        tipoId: curso.id,
        data: somarDias(HOJE, -500),
        cargaHoraria: 4,
        instrutorNome: "Bombeiro de fora",
        participantes: [bia.membroId],
      },
      ip,
    );
    await treinos.marcarPresenca(
      ator,
      { id, membroIds: [bia.membroId], presenca: "presente" },
      ip,
    );
    await treinos.fecharTreinamento(ator, { id }, ip);
  }, 180_000);

  it("Próximos meses conta o prazo que vence hoje, e não o retirado nem o prazo desligado", async () => {
    expect(await proximosMeses(ator, {}, DIA)).toEqual([
      { mes: "2033-03", prazos: 1 },
      { mes: "2033-04", prazos: 0 },
      { mes: "2033-05", prazos: 0 },
      { mes: "2033-06", prazos: 0 },
      { mes: "2033-07", prazos: 0 },
      { mes: "2033-08", prazos: 0 },
    ]);
    // No dia seguinte, o que vencia "hoje" já passou.
    expect((await proximosMeses(ator, {}, "2033-03-16"))?.[0].prazos).toBe(0);
  });

  it("Pede atenção para no teto, com as primeiras linhas da lista", async () => {
    const tudo = await listarAlertas(ator);
    expect(tudo.total).toBeGreaterThan(TETO_DO_PEDE_ATENCAO);
    const bloco = (await painel(ator, { atencao: 10_000 })).pedeAtencao;
    expect(bloco?.itens).toHaveLength(TETO_DO_PEDE_ATENCAO);
    expect(bloco?.itens).toEqual(tudo.itens.slice(0, TETO_DO_PEDE_ATENCAO));
    expect(bloco?.total).toBe(tudo.total);
  });

  it("Pede atenção corta o certificado pela unidade pedida", async () => {
    const certificados = async (unidadeId: string) =>
      (await listarAlertas(ator, { unidadeId })).itens.filter(
        (a) => a.linha === "treinamento",
      ).length;
    // A Bia é da Filial: o certificado dela aparece lá e não na Matriz.
    expect(await certificados(filial)).toBe(1);
    expect(await certificados(matriz)).toBe(0);
    for (const unidadeId of [filial, matriz]) {
      const tudo = await listarAlertas(ator, { unidadeId });
      const bloco = (await painel(ator, { unidadeId, atencao: 20 }))
        .pedeAtencao;
      expect(bloco?.total).toBe(tudo.total);
      expect(bloco?.itens).toEqual(tudo.itens.slice(0, 20));
    }
    // Na Filial só há o certificado.
    const naFilial = (await painel(ator, { unidadeId: filial, atencao: 20 }))
      .pedeAtencao;
    expect(naFilial?.itens.some((a) => a.linha === "treinamento")).toBe(true);
  });

  it("Por prédio esconde o prédio de unidade arquivada", async () => {
    const { id: velha } = await criarUnidade(ator, "Velha", ip);
    const predio = await novoPredio(ator, velha, "Galpão");
    expect((await porPredio(ator)).some((p) => p.id === predio.id)).toBe(true);
    expect(
      (await porPredio(ator, { unidadeId: velha })).map((p) => p.nome),
    ).toEqual(["Galpão"]);
    await arquivarUnidade(ator, velha, true, ip);
    expect((await porPredio(ator)).some((p) => p.id === predio.id)).toBe(false);
    expect(await porPredio(ator, { unidadeId: velha })).toEqual([]);
  });
});
