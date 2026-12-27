import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as rondas from "@/modulos/rondas/consulta";
import {
  type PedidoDeInspecao,
  salvarInspecao,
} from "@/modulos/rondas/inspecao";
import * as planejamento from "@/modulos/rondas/planejamento";
import { adicionarEquipamentos } from "./cadastro";
import { equipamentosParaMarcar, listarEquipamentos } from "./consulta";
import { retirarDeUso } from "./operacoes";
import {
  GRUPOS_DE_PRAZO,
  hojeEmBrasilia,
  type OrdemDaLista,
  somarDias,
} from "./regras";
import { prazo } from "./schema";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// O que a lista ganhou para a interface nova: ordem por coluna, contagem para
// as abas e a última inspeção. A última inspeção é dado de ronda: só aparece,
// e só ordena, onde a pessoa vê as rondas.

// O meio do mês, como no teste do Painel: a ronda aceita inspeção sem depender
// do dia em que o teste roda. Só o relógio do código; o do banco é o de verdade.
const AGORA = new Date();
// Já aqui, e não num beforeAll: as datas dos prazos, logo abaixo, saem deste
// relógio.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(
  new Date(Date.UTC(AGORA.getUTCFullYear(), AGORA.getUTCMonth(), 15, 15)),
);
afterAll(() => vi.useRealTimers());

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
  return { ator, unidadeId: (await estruturaDaEmpresa(ator))[0].id };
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

/** Os dois prazos do extintor, na mão. */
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

/** Uma pessoa com um cargo por lugar: [permissões, prédio ou null (empresa)]. */
async function pessoa(dono: Ator, cargos: [string[], string | null][]) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  const [m] = await comContexto(dono, (tx) =>
    tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning(),
  );
  for (const [permissoes, edificacaoId] of cargos) {
    const { id: cargoId } = await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    );
    await comContexto(dono, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: edificacaoId ? unidadeId : null,
        edificacaoId,
      }),
    );
  }
  return atorDe(conta.id);
}

/** Uma inspeção com tudo conforme. */
async function inspecionar(
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
  motivoDeRefazer?: string,
) {
  const tela = await rondas.telaDeInspecao(ator, rondaId, equipamentoId);
  if (!tela) throw new Error("sem tela");
  const respostas: PedidoDeInspecao["respostas"] = tela.itens.map((item) => ({
    itemId: item.id,
    resposta: "conforme",
  }));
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
      ...(motivoDeRefazer && { motivoDeRefazer }),
    },
    ip,
  );
}

const PASSOU = somarDias(HOJE, -10);
const PERTO = somarDias(HOJE, 10);
const LONGE = somarDias(HOJE, 400);

let dono: Ator;
let unidadeId: string;
let sede: { id: string; terreo: string };
let anexo: { id: string; terreo: string };
// a: Sede, EXT-003, vencido. b: Anexo, EXT-001, a vencer. c: Sede, EXT-002,
// em dia. d: Anexo, EXT-004, sem data. placa: Sede, sem prazo.
let a: string;
let b: string;
let c: string;
let d: string;
let rondaDeExtintores: string;
let outra: Ator;

const codigos = async (ator: Ator, ordem?: OrdemDaLista | null, filtros = {}) =>
  (await listarEquipamentos(ator, null, filtros, { ordem })).itens.map(
    (i) => i.codigo,
  );

beforeAll(async () => {
  ({ ator: dono, unidadeId } = await novaEmpresa("Lista A"));
  sede = await novoPredio(dono, unidadeId, "Sede");
  anexo = await novoPredio(dono, unidadeId, "Anexo");
  a = await cadastrar(dono, sede.terreo, "EXT-003");
  b = await cadastrar(dono, anexo.terreo, "EXT-001");
  c = await cadastrar(dono, sede.terreo, "EXT-002");
  d = await cadastrar(dono, anexo.terreo, "EXT-004");
  await cadastrar(dono, sede.terreo, "SIN-001", "sinalizacao");
  await vence(dono, a, PASSOU, LONGE);
  await vence(dono, b, PERTO, LONGE);
  await vence(dono, c, LONGE, somarDias(LONGE, 30));
  await vence(dono, d, null, null);
  await planejamento.criarProgramacoes(
    dono,
    {
      tipos: ["extintor"],
      unidadeId,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  const lista = (await rondas.listarRondas(dono)).rondas;
  rondaDeExtintores = lista.find((r) => r.tipo === "extintor")?.id ?? "";
  // Primeiro o c, depois o a: a inspeção mais nova é a do a.
  await inspecionar(dono, rondaDeExtintores, c);
  await inspecionar(dono, rondaDeExtintores, a);

  outra = (await novaEmpresa("Lista B")).ator;
}, 180_000);

describe("listarEquipamentos, ordem por coluna", () => {
  it("sem ordem, ou com ordem torta, vale a de sempre", async () => {
    const padrao = await codigos(dono);
    expect(padrao).toHaveLength(5);
    expect(await codigos(dono, null)).toEqual(padrao);
    for (const torta of [
      { por: "senha", sentido: "asc" },
      { por: "codigo; drop table equipamento", sentido: "desc" },
      "prazo",
      {},
    ]) {
      expect(await codigos(dono, torta as never)).toEqual(padrao);
    }
  });

  it("ordena pelo código, nos dois sentidos", async () => {
    const crescente = ["EXT-001", "EXT-002", "EXT-003", "EXT-004", "SIN-001"];
    expect(await codigos(dono, { por: "codigo", sentido: "asc" })).toEqual(
      crescente,
    );
    expect(await codigos(dono, { por: "codigo", sentido: "desc" })).toEqual(
      [...crescente].reverse(),
    );
  });

  it("ordena pelo prédio, e o código desempata sempre crescente", async () => {
    expect(await codigos(dono, { por: "predio", sentido: "asc" })).toEqual([
      "EXT-001",
      "EXT-004",
      "EXT-002",
      "EXT-003",
      "SIN-001",
    ]);
    expect(await codigos(dono, { por: "predio", sentido: "desc" })).toEqual([
      "EXT-002",
      "EXT-003",
      "SIN-001",
      "EXT-001",
      "EXT-004",
    ]);
  });

  it("ordena pelo tipo", async () => {
    const porTipo = await codigos(dono, { por: "tipo", sentido: "desc" });
    expect(porTipo[0]).toBe("SIN-001");
    expect(porTipo.slice(1)).toEqual([
      "EXT-001",
      "EXT-002",
      "EXT-003",
      "EXT-004",
    ]);
  });

  it("ordena pelo próximo prazo, e quem não tem data fica no fim nos dois sentidos", async () => {
    // a venceu, b vence logo, c vence longe; d (sem data) e a placa, no fim.
    expect(await codigos(dono, { por: "prazo", sentido: "asc" })).toEqual([
      "EXT-003",
      "EXT-001",
      "EXT-002",
      "EXT-004",
      "SIN-001",
    ]);
    expect(await codigos(dono, { por: "prazo", sentido: "desc" })).toEqual([
      "EXT-002",
      "EXT-001",
      "EXT-003",
      "EXT-004",
      "SIN-001",
    ]);
  });

  it("ordena pela última inspeção, e quem nunca foi inspecionado fica no fim", async () => {
    expect(await codigos(dono, { por: "inspecao", sentido: "desc" })).toEqual([
      "EXT-003",
      "EXT-002",
      "EXT-001",
      "EXT-004",
      "SIN-001",
    ]);
    expect(await codigos(dono, { por: "inspecao", sentido: "asc" })).toEqual([
      "EXT-002",
      "EXT-003",
      "EXT-001",
      "EXT-004",
      "SIN-001",
    ]);
  });

  it("a ordem vale junto com os filtros e não muda o total", async () => {
    const filtros = { edificacaoId: sede.id };
    const ordem = { por: "codigo", sentido: "desc" } as const;
    expect(await codigos(dono, ordem, filtros)).toEqual([
      "SIN-001",
      "EXT-003",
      "EXT-002",
    ]);
    const sem = await listarEquipamentos(dono, null, filtros);
    const com = await listarEquipamentos(dono, null, filtros, { ordem });
    expect(com.total).toBe(sem.total);
    expect(com.contagens).toEqual(sem.contagens);
    expect(com.abas).toEqual(sem.abas);
    expect(com.grupos).toEqual(sem.grupos);
  });

  it("'Marcar os N' segue a ordem que a pessoa está vendo", async () => {
    const ordem = { por: "codigo", sentido: "desc" } as const;
    const naLista = await codigos(dono, ordem);
    const marcados = (
      await equipamentosParaMarcar(dono, null, {}, { ordem })
    ).itens.map((i) => i.codigo);
    expect(marcados).toEqual(naLista);
    const padrao = (await equipamentosParaMarcar(dono, null, {})).itens.map(
      (i) => i.codigo,
    );
    expect(padrao).toEqual(await codigos(dono));
  });
});

describe("listarEquipamentos, abas", () => {
  const ABAS = {
    todos: 5,
    vencido: 1,
    breve: 1,
    sem_data: 1,
    em_dia: 1,
    sem_prazo: 1,
  };

  it("cada aba conta o que ela abre, e as cinco somam todos", async () => {
    const { abas, total } = await listarEquipamentos(dono, null, {});
    expect(abas).toEqual(ABAS);
    expect(abas.todos).toBe(total);
    let soma = 0;
    for (const grupo of GRUPOS_DE_PRAZO) {
      const naAba = await listarEquipamentos(dono, null, { grupo });
      expect(naAba.total).toBe(abas[grupo]);
      expect(naAba.itens).toHaveLength(abas[grupo]);
      // Toda linha da aba tem a etiqueta da aba.
      expect(naAba.itens.every((i) => i.grupo === grupo)).toBe(true);
      soma += naAba.total;
    }
    expect(soma).toBe(abas.todos);
  });

  it("um prazo vencido e outro a vencer: conta só em vencido", async () => {
    // O "e" ganha um segundo prazo perto de vencer, ao lado do vencido.
    const e = await cadastrar(dono, sede.terreo, "EXT-009");
    await vence(dono, e, PASSOU, PERTO);
    try {
      const { abas, itens } = await listarEquipamentos(dono, null, {});
      expect(abas).toEqual({ ...ABAS, todos: 6, vencido: 2 });
      expect(itens.find((i) => i.id === e)?.pior).toBe("vencido");
      const codigosDe = async (grupo: "vencido" | "breve") =>
        (await listarEquipamentos(dono, null, { grupo })).itens.map(
          (i) => i.codigo,
        );
      expect(await codigosDe("vencido")).toContain("EXT-009");
      // A aba "A vencer" não mostra linha com etiqueta "Vencido".
      expect(await codigosDe("breve")).toEqual(["EXT-001"]);
      // O filtro antigo, por "algum prazo assim", continua achando os dois.
      const { contagens, total } = await listarEquipamentos(dono, null, {
        prazo: "breve",
      });
      expect(contagens).toEqual({ vencido: 2, breve: 2, sem_data: 1 });
      expect(total).toBe(2);
    } finally {
      await retirarDeUso(dono, e, { versao: 1, motivo: "condenado" }, ip);
    }
    expect((await listarEquipamentos(dono, null, {})).abas).toEqual(ABAS);
  });

  it("um prazo sem data ao lado de um em dia: a etiqueta é 'sem data', e a aba também", async () => {
    const e = await cadastrar(dono, sede.terreo, "EXT-010");
    await vence(dono, e, LONGE, null);
    try {
      const { abas, itens } = await listarEquipamentos(dono, null, {});
      expect(itens.find((i) => i.id === e)?.pior).toBe("sem_data");
      expect(abas).toEqual({ ...ABAS, todos: 6, sem_data: 2 });
    } finally {
      await retirarDeUso(dono, e, { versao: 1, motivo: "condenado" }, ip);
    }
  });

  it("não muda com a aba escolhida, e muda com os outros filtros", async () => {
    for (const grupo of GRUPOS_DE_PRAZO) {
      expect((await listarEquipamentos(dono, null, { grupo })).abas).toEqual(
        ABAS,
      );
    }
    expect(
      (await listarEquipamentos(dono, null, { prazo: "vencido" })).abas,
    ).toEqual(ABAS);
    expect(
      (await listarEquipamentos(dono, null, { edificacaoId: anexo.id })).abas,
    ).toEqual({
      todos: 2,
      vencido: 0,
      breve: 1,
      sem_data: 1,
      em_dia: 0,
      sem_prazo: 0,
    });
    expect((await listarEquipamentos(dono, "sinalizacao", {})).abas).toEqual({
      todos: 1,
      vencido: 0,
      breve: 0,
      sem_data: 0,
      em_dia: 0,
      sem_prazo: 1,
    });
    // Aba torta, vinda do navegador, é ignorada.
    expect(
      (await listarEquipamentos(dono, null, { grupo: "x" as never })).total,
    ).toBe(5);
  });

  it("'Marcar os N' respeita a aba", async () => {
    const marcados = await equipamentosParaMarcar(dono, null, {
      grupo: "breve",
    });
    expect(marcados.itens.map((i) => i.codigo)).toEqual(["EXT-001"]);
  });

  it("conta só o que a pessoa vê, e nada de outra empresa", async () => {
    const soAnexo = await pessoa(dono, [[["equipamentos.ver"], anexo.id]]);
    expect((await listarEquipamentos(soAnexo, null, {})).abas).toEqual({
      todos: 2,
      vencido: 0,
      breve: 1,
      sem_data: 1,
      em_dia: 0,
      sem_prazo: 0,
    });
    const dela = await listarEquipamentos(outra, null, {});
    expect(dela.itens).toEqual([]);
    expect(dela.abas).toEqual({
      todos: 0,
      vencido: 0,
      breve: 0,
      sem_data: 0,
      em_dia: 0,
      sem_prazo: 0,
    });
  });
});

describe("listarEquipamentos, última inspeção", () => {
  const ultimas = async (ator: Ator, ordem?: OrdemDaLista) =>
    Object.fromEntries(
      (await listarEquipamentos(ator, null, {}, { ordem })).itens.map((i) => [
        i.codigo,
        i.ultimaInspecao,
      ]),
    );

  it("mostra a data a quem vê as rondas, e null em 'em' a quem nunca foi inspecionado", async () => {
    const u = await ultimas(dono);
    expect(u["EXT-003"]?.em).toBeInstanceOf(Date);
    expect(u["EXT-002"]?.em).toBeInstanceOf(Date);
    expect(u["EXT-003"]?.em?.getTime()).toBeGreaterThan(
      u["EXT-002"]?.em?.getTime() ?? Number.POSITIVE_INFINITY,
    );
    expect(u["EXT-001"]).toEqual({ em: null });
    expect(u["EXT-004"]).toEqual({ em: null });
    expect(u["SIN-001"]).toEqual({ em: null });
  });

  it("quem não vê rondas não recebe a data, e a ordem não a entrega", async () => {
    const semRondas = await pessoa(dono, [[["equipamentos.ver"], null]]);
    const u = await ultimas(semRondas);
    expect(Object.keys(u)).toHaveLength(5);
    expect(Object.values(u).every((v) => v === null)).toBe(true);
    // Para ela, ninguém tem o dado: sobra o desempate pelo código.
    for (const sentido of ["asc", "desc"] as const) {
      expect(await codigos(semRondas, { por: "inspecao", sentido })).toEqual([
        "EXT-001",
        "EXT-002",
        "EXT-003",
        "EXT-004",
        "SIN-001",
      ]);
    }
  });

  it("quem vê rondas só num prédio recebe a data só dele, e a ordem não conta o resto", async () => {
    // Vê todos os equipamentos, mas as rondas só do Anexo.
    const meio = await pessoa(dono, [
      [["equipamentos.ver"], null],
      [["rondas.ver"], anexo.id],
    ]);
    await inspecionar(dono, rondaDeExtintores, d);
    const u = await ultimas(meio);
    // Sede: inspecionados, mas ela não vê as rondas de lá.
    expect(u["EXT-003"]).toBeNull();
    expect(u["EXT-002"]).toBeNull();
    expect(u["SIN-001"]).toBeNull();
    // Anexo: vê, e sabe distinguir "nunca" de "tem data".
    expect(u["EXT-001"]).toEqual({ em: null });
    expect(u["EXT-004"]?.em).toBeInstanceOf(Date);
    // Só o d tem dado para ela; os inspecionados da Sede ficam com os sem dado.
    for (const sentido of ["asc", "desc"] as const) {
      expect(await codigos(meio, { por: "inspecao", sentido })).toEqual([
        "EXT-004",
        "EXT-001",
        "EXT-002",
        "EXT-003",
        "SIN-001",
      ]);
    }
    // E o dono, que vê tudo, tem agora o d como o mais novo.
    expect(
      (await codigos(dono, { por: "inspecao", sentido: "desc" })).slice(0, 3),
    ).toEqual(["EXT-004", "EXT-003", "EXT-002"]);
  });

  it("rondas.ver numa unidade vale para os prédios dela, e só para eles", async () => {
    const { id: filial } = await criarUnidade(dono, "Filial", ip);
    const galpao = await novoPredio(dono, filial, "Galpão");
    await cadastrar(dono, galpao.terreo, "EXT-005");
    const com = async (unidade: string) => {
      const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
      usuarios.push(conta.id);
      const { organizacaoId } = dono;
      const cargo = async (permissoes: string[]) =>
        (
          await criarCargo(
            dono,
            {
              nome: `Cargo ${randomUUID().slice(0, 8)}`,
              descricao: "",
              permissoes,
            },
            ip,
          )
        ).id;
      const ver = await cargo(["equipamentos.ver"]);
      const ronda = await cargo(["rondas.ver"]);
      await comContexto(dono, async (tx) => {
        const [m] = await tx
          .insert(membro)
          .values({ organizacaoId, usuarioId: conta.id })
          .returning();
        await tx.insert(atribuicaoCargo).values([
          { organizacaoId, membroId: m.id, cargoId: ver },
          { organizacaoId, membroId: m.id, cargoId: ronda, unidadeId: unidade },
        ]);
      });
      return atorDe(conta.id);
    };
    // Rondas na Matriz: as datas de lá, e nada da Filial.
    const daMatriz = await ultimas(await com(unidadeId));
    expect(daMatriz["EXT-003"]?.em).toBeInstanceOf(Date);
    expect(daMatriz["EXT-001"]).toEqual({ em: null });
    expect(daMatriz["EXT-005"]).toBeNull();
    // Rondas na Filial: o contrário, e a ordem não entrega as da Matriz.
    const daFilial = await com(filial);
    const u = await ultimas(daFilial);
    expect(u["EXT-005"]).toEqual({ em: null });
    expect(u["EXT-003"]).toBeNull();
    expect(u["EXT-004"]).toBeNull();
    expect(
      await codigos(daFilial, { por: "inspecao", sentido: "desc" }),
    ).toEqual([
      "EXT-001",
      "EXT-002",
      "EXT-003",
      "EXT-004",
      "EXT-005",
      "SIN-001",
    ]);
  });
});

// O que a revisão da T-131b achou sem teste: a regra estava certa, mas trocá-la
// não derrubava teste nenhum. Fica no fim: os casos acrescentam equipamentos.
describe("listarEquipamentos, bordas da ordem e da última inspeção", () => {
  it("a ordem por tipo é a das famílias, não a do alfabeto", async () => {
    // "alarme" vem primeiro no alfabeto e quase por último nas famílias.
    await cadastrar(dono, sede.terreo, "ALA-001", "alarme");
    const tipos = (
      await listarEquipamentos(
        dono,
        null,
        { edificacaoId: sede.id },
        { ordem: { por: "tipo", sentido: "asc" } },
      )
    ).itens.map((i) => i.tipo);
    expect([...new Set(tipos)]).toEqual(["extintor", "sinalizacao", "alarme"]);
  });

  it("a ordem por código é a de quem lê: E-2 antes de E-10", async () => {
    const outro = await novoPredio(dono, unidadeId, "Oficina");
    await cadastrar(dono, outro.terreo, "E-10");
    await cadastrar(dono, outro.terreo, "E-2");
    const filtros = { edificacaoId: outro.id };
    expect(
      await codigos(dono, { por: "codigo", sentido: "asc" }, filtros),
    ).toEqual(["E-2", "E-10"]);
    expect(
      await codigos(dono, { por: "codigo", sentido: "desc" }, filtros),
    ).toEqual(["E-10", "E-2"]);
  });

  it("a inspeção substituída não conta, e a da fila vale pela hora em que foi feita", async () => {
    // O b é inspecionado duas vezes: a primeira fica substituída.
    await inspecionar(dono, rondaDeExtintores, b);
    await inspecionar(dono, rondaDeExtintores, b, "Conferi de novo o lacre.");
    // A que vale passa a ser "da fila", feita dois dias antes de chegar. Só o
    // dono do banco muda essas colunas.
    const banco = new Client({ connectionString: urlDoDono() });
    await banco.connect();
    let feitaEm: Date;
    try {
      const { rows } = await banco.query(
        `update inspecao set origem = 'fila', feita_em = criado_em - interval '2 days'
          where equipamento_id = $1 and substituida_por is null
          returning feita_em`,
        [b],
      );
      expect(rows).toHaveLength(1);
      feitaEm = new Date(rows[0].feita_em);
      const { rows: velhas } = await banco.query(
        "select criado_em from inspecao where equipamento_id = $1 and substituida_por is not null",
        [b],
      );
      // A substituída chegou depois da hora "feita" da que vale: se contasse,
      // ganharia.
      expect(velhas).toHaveLength(1);
      expect(new Date(velhas[0].criado_em).getTime()).toBeGreaterThan(
        feitaEm.getTime(),
      );
    } finally {
      await banco.end();
    }
    const { itens } = await listarEquipamentos(dono, null, {});
    const doB = itens.find((i) => i.id === b)?.ultimaInspecao;
    // Nem a hora da substituída, nem a hora da chegada: a hora em que foi feita.
    expect(doB?.em?.getTime()).toBe(feitaEm.getTime());
    // Na ordem, é a mais antiga de todas as inspecionadas.
    const crescente = await codigos(dono, { por: "inspecao", sentido: "asc" });
    expect(crescente[0]).toBe("EXT-001");
    const decrescente = await codigos(dono, {
      por: "inspecao",
      sentido: "desc",
    });
    const inspecionados = itens.filter((i) => i.ultimaInspecao?.em).length;
    expect(decrescente[inspecionados - 1]).toBe("EXT-001");
  });
});
