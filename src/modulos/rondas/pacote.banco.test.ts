import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { REGRAS } from "@/modulos/identidade/limite";
import * as sessao from "@/modulos/identidade/sessao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";
import { RECARREGUE } from "./comum";
import * as consulta from "./consulta";
import { enviarFoto } from "./fotos";
import { type PedidoDeInspecao, salvarInspecao } from "./inspecao";
import * as justificativas from "./justificativas";
import { fimDoMes } from "./lista";
import {
  DIAS_DA_FILA,
  OUTRA_CONTA,
  PACOTE_VENCIDO,
  type PacoteDoPavimento,
  pacoteDoPavimento,
  recusaDaFila,
} from "./pacote";
import * as planejamento from "./planejamento";
import { hojeDasRondas, mesDe, somarAoMes } from "./regras";
import { inspecao } from "./schema";

vi.mock("server-only", () => ({}));
vi.mock("./armazenamento", async (original) => {
  const real = await original<typeof import("./armazenamento")>();
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const pasta = mkdtempSync(`${tmpdir()}/fotos-`);
  return { ...real, armazenamento: () => real.emDisco(pasta) };
});
// As ações leem a sessão do pedido: aqui cada teste diz quem está logado.
const sessaoDe = vi.hoisted(() => ({
  atual: null as null | { user: { id: string; trocarSenha?: boolean } },
  redirecionou: 0,
}));
vi.mock("@/modulos/identidade/sessao", () => ({
  obterSessao: async () => sessaoDe.atual,
  // As ações da fila nunca podem chegar aqui: é o que redireciona.
  exigirContexto: async () => {
    sessaoDe.redirecionou += 1;
    throw new Error("redirecionaria");
  },
}));
vi.mock("@/modulos/identidade/ip", () => ({
  ipDaRequisicao: async () => "203.0.113.9",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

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

async function comoDono(comando: string, valores: unknown[] = []) {
  const dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
  try {
    await dono.query(comando, valores);
  } finally {
    await dono.end();
  }
}

const extintores = (ator: Ator, localId: string, codigo: string, n: number) =>
  adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: n,
      codigo,
      localId,
      atributos: { agente: "po_abc", carga: "6" },
      prazos: {
        recarga: {
          feitoEm: somarDias(hojeEmBrasilia(), -30),
          venceEm: somarDias(hojeEmBrasilia(), 300),
        },
      },
    },
    ip,
  ).then((r) => r.ids);

/** Sede com Térreo (3 extintores) e 1º andar (1), Anexo com 1, e a ronda. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Subsolo",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const predio = async (nome: string, pavimentos: string[]) => {
    const { id } = await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome, pavimentos },
      ip,
    );
    const andares = await comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, id)),
    );
    const de = (n: string) => andares.find((a) => a.nome === n)?.id ?? "";
    return { id, de };
  };
  const sede = await predio("Sede", ["Térreo", "1º andar"]);
  const anexo = await predio("Anexo", ["Térreo"]);
  const terreo = sede.de("Térreo");
  const ids = await extintores(ator, terreo, "EXT-001", 3);
  const [doAndar] = await extintores(ator, sede.de("1º andar"), "EXT-101", 1);
  const [doAnexo] = await extintores(ator, anexo.de("Térreo"), "EXT-201", 1);
  await planejamento.criarProgramacoes(
    ator,
    {
      tipos: ["extintor"],
      unidadeId: matriz.id,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  const ronda = (await consulta.listarRondas(ator)).rondas[0];
  return {
    ator,
    unidadeId: matriz.id,
    sede: sede.id,
    anexo: anexo.id,
    terreo,
    andar: sede.de("1º andar"),
    terreoDoAnexo: anexo.de("Térreo"),
    ids,
    doAndar,
    doAnexo,
    rondaId: ronda.id as string,
  };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

async function pessoa(
  e: Empresa,
  permissoes: string[],
  edificacaoId: string,
  nome = "Fulana de Tal",
) {
  const { id: cargoId } = await criarCargo(
    e.ator,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const email = emailAleatorio();
  const conta = await criarContaConfirmada(email, SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  const membroId = await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id, nome })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: e.unidadeId,
      edificacaoId,
    });
    return m.id;
  });
  return { ator: await atorDe(conta.id), email, membroId, nome };
}

/** O pedido que a fila guardaria: tudo conforme, com o pacote. */
function daFila(
  pacote: PacoteDoPavimento,
  equipamentoId: string,
  mais: Partial<PedidoDeInspecao> = {},
): PedidoDeInspecao {
  const q = pacote.equipamentos.find((x) => x.id === equipamentoId);
  if (!q) throw new Error("fora do pacote");
  return {
    id: randomUUID(),
    rondaId: pacote.ronda.id,
    equipamentoId,
    checklistVersao: pacote.checklistVersao,
    equipamentoVersao: q.versao,
    comecouEm: pacote.saiuEm,
    aberta: "lista",
    respostas: q.itemIds.map((itemId) => ({ itemId, resposta: "conforme" })),
    pacote: {
      pavimentoId: pacote.pavimento.id,
      saiuEm: pacote.saiuEm,
      valeAte: pacote.valeAte,
      chaveLocal: pacote.chaveLocal,
      selo: pacote.selo,
    },
    ...mais,
  };
}

/** Como a ação responderia: o código, ou "ok". */
async function codigo(acao: () => Promise<unknown>) {
  try {
    // A recusa de saída é lançada antes de haver promessa.
    await acao();
    return "ok";
  } catch (erro) {
    return recusaDaFila(erro)?.recusa ?? `falha: ${erro}`;
  }
}

const gravadas = (ator: Ator, equipamentoId: string) =>
  comContexto(ator, (tx) =>
    tx.$count(inspecao, eq(inspecao.equipamentoId, equipamentoId)),
  );

const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 10, 0, 10, 1, 1, 0x11, 0, 0xff, 0xda, 0,
  2, 0x12, 0xff, 0xd9,
]);

describe("pacote do pavimento, para a ronda sem sinal", () => {
  let e: Empresa;
  let outra: Empresa;
  beforeAll(async () => {
    e = await empresa();
    outra = await empresa();
  }, 120_000);

  it("leva só os campos da lista, e nada de pessoa nenhuma", async () => {
    // Outra pessoa, com nome, inspeciona um e justifica outro: o pacote diz
    // que foi feito, não por quem.
    const colega = await pessoa(
      e,
      ["rondas.ver", "rondas.inspecionar"],
      e.sede,
      "Marlene Quintanilha",
    );
    const antes = await pacoteDoPavimento(colega.ator, e.rondaId, e.terreo);
    const foto = (equipamentoId: string) =>
      enviarFoto(colega.ator, {
        equipamentoId,
        dados: JPEG,
        daGaleria: false,
      }).then((f) => f.id);
    // Reprova um item crítico: abre não-conformidade, com responsável e texto
    // na tabela. Ao pacote só vão o número e a pergunta.
    const reprovada = daFila(antes, e.ids[0]);
    const critico = antes.itens.find(
      (i) => i.critico && antes.equipamentos[0].itemIds.includes(i.id),
    );
    if (!critico) throw new Error("sem item crítico");
    reprovada.respostas = await Promise.all(
      reprovada.respostas.map(async (r) =>
        r.itemId === critico.id
          ? {
              itemId: r.itemId,
              resposta: "nao_conforme" as const,
              fotoIds: [await foto(e.ids[0])],
            }
          : r,
      ),
    );
    reprovada.observacao = "Visto por Marlene Quintanilha";
    await salvarInspecao(colega.ator, reprovada, ip);
    const fotoId = await foto(e.ids[1]);
    await justificativas.registrarSemAcesso(
      colega.ator,
      {
        id: randomUUID(),
        rondaId: e.rondaId,
        equipamentoId: e.ids[1],
        motivo: "porta_trancada",
        fotoIds: [fotoId],
      },
      ip,
    );

    const pacote = await pacoteDoPavimento(e.ator, e.rondaId, e.terreo);
    // A lista fechada. Campo novo no pacote quebra aqui de propósito: o que
    // entra fica guardado no aparelho de quem faz a ronda.
    const chaves = (o: object) => Object.keys(o).sort();
    expect(chaves(pacote)).toEqual(
      [
        "chaveLocal",
        "checklistVersao",
        "equipamentos",
        "filaAte",
        "itens",
        "pavimento",
        "ronda",
        "saiuEm",
        "selo",
        "valeAte",
        "versao",
      ].sort(),
    );
    expect(chaves(pacote.ronda)).toEqual(["fazerAte", "id", "mes", "tipo"]);
    expect(chaves(pacote.pavimento)).toEqual([
      "edificacao",
      "edificacaoId",
      "id",
      "nome",
    ]);
    expect(pacote.versao).toBe(2);
    // As perguntas vêm uma vez só, cada uma com estes campos e mais nenhum.
    expect(pacote.itens.length).toBeGreaterThan(0);
    expect(new Set(pacote.itens.map((i) => i.id)).size).toBe(
      pacote.itens.length,
    );
    const permitidasNoItem = new Set([
      "id",
      "pergunta",
      "comoVerificar",
      "problema",
      "critico",
      "prazo",
    ]);
    for (const item of pacote.itens) {
      expect(Object.keys(item).filter((c) => !permitidasNoItem.has(c))).toEqual(
        [],
      );
    }
    const idsDosItens = new Set(pacote.itens.map((i) => i.id));
    for (const q of pacote.equipamentos) {
      expect(chaves(q)).toEqual(
        [
          "abertas",
          "codigo",
          "descricao",
          "endereco",
          "id",
          "itemIds",
          "jaInspecionado",
          "justificado",
          "prazos",
          "referencia",
          "tipo",
          "versao",
        ].sort(),
      );
      expect(q.itemIds.length).toBeGreaterThan(0);
      // Só apontam para perguntas que vieram, e na ordem delas.
      expect(q.itemIds.filter((id) => !idsDosItens.has(id))).toEqual([]);
      expect(q.itemIds).toEqual(
        pacote.itens.map((i) => i.id).filter((id) => q.itemIds.includes(id)),
      );
      // Vazio, o laço de baixo não provaria nada.
      expect(q.prazos.length).toBeGreaterThan(0);
      for (const p of q.prazos) expect(chaves(p)).toEqual(["tipo", "venceEm"]);
      // A pergunta de prazo acha a data nos prazos do equipamento.
      const dePrazo = pacote.itens.filter(
        (i) => i.prazo && q.itemIds.includes(i.id),
      );
      // A recarga foi cadastrada com data; as outras podem não ter.
      expect(
        dePrazo.filter((i) => q.prazos.find((p) => p.tipo === i.prazo)?.venceEm)
          .length,
      ).toBeGreaterThan(0);
    }
    const [aberta, ...outras] = pacote.equipamentos[0].abertas;
    expect(outras).toEqual([]);
    expect(chaves(aberta)).toEqual(["itemId", "numero"]);
    expect(aberta.itemId).toBe(critico.id);
    expect(
      pacote.equipamentos.map((q) => [
        q.codigo,
        q.jaInspecionado,
        q.justificado,
      ]),
    ).toEqual([
      ["EXT-001", true, false],
      ["EXT-002", false, true],
      ["EXT-003", false, false],
    ]);
    expect(pacote.equipamentos[0].endereco).toEqual(["Térreo"]);

    // Nada que identifique alguém, nem quem pediu.
    const texto = JSON.stringify(pacote);
    for (const proibido of [
      colega.ator.usuarioId,
      colega.membroId,
      colega.email,
      "Marlene",
      "Quintanilha",
      e.ator.usuarioId,
      e.ator.membroId,
      e.ator.organizacaoId,
    ]) {
      expect(texto.includes(proibido)).toBe(false);
    }
    expect(texto).not.toMatch(/cpf|e-?mail|usuario|membro|senha/i);
  });

  it("só o pavimento pedido, e só o que está em uso", async () => {
    const t = await empresa();
    await comoDono(
      "update equipamento set situacao = 'manutencao' where id = $1",
      [t.ids[2]],
    );
    const pacote = await pacoteDoPavimento(t.ator, t.rondaId, t.terreo);
    expect(pacote.equipamentos.map((q) => q.id)).toEqual([t.ids[0], t.ids[1]]);
    expect(pacote.pavimento).toMatchObject({
      nome: "Térreo",
      edificacao: "Sede",
    });
    const doAnexo = await pacoteDoPavimento(t.ator, t.rondaId, t.terreoDoAnexo);
    expect(doAnexo.equipamentos.map((q) => q.id)).toEqual([t.doAnexo]);
  });

  it("validade: até o fim do dia seguinte para começar, 7 dias para chegar", async () => {
    const mes = mesDe(hojeDasRondas());
    // Dia 10, 22h de Brasília.
    const agora = new Date(`${mes}-11T01:00:00.000Z`);
    const pacote = await pacoteDoPavimento(e.ator, e.rondaId, e.terreo, agora);
    expect(pacote.saiuEm).toBe(agora.toISOString());
    // Meia-noite de Brasília do fim do dia 11.
    expect(pacote.valeAte).toBe(`${mes}-12T03:00:00.000Z`);
    expect(pacote.filaAte).toBe(`${mes}-18T01:00:00.000Z`);
    expect(DIAS_DA_FILA).toBe(7);
  });

  it("o pacote não promete mais que a ronda: para na virada do mês", async () => {
    const mes = mesDe(hojeDasRondas());
    const fecha = fimDoMes(mes);
    // Último dia do mês, 22h de Brasília: a ronda fecha às 2h.
    const noFim = new Date(fecha.getTime() - 4 * 3_600_000);
    const pacote = await pacoteDoPavimento(e.ator, e.rondaId, e.terreo, noFim);
    expect(pacote.valeAte).toBe(fecha.toISOString());
    expect(pacote.filaAte).toBe(fecha.toISOString());
    // Três dias antes: começa-se até o fim do dia seguinte, a fila para no mês.
    const antes = new Date(fecha.getTime() - 76 * 3_600_000);
    const outro = await pacoteDoPavimento(e.ator, e.rondaId, e.terreo, antes);
    expect(Date.parse(outro.valeAte)).toBeLessThan(fecha.getTime());
    expect(outro.filaAte).toBe(fecha.toISOString());
  });

  it("quem não faz ronda no prédio ouve o mesmo que de um pavimento que não existe", async () => {
    const soNoAnexo = await pessoa(
      e,
      ["rondas.ver", "rondas.inspecionar"],
      e.anexo,
    );
    const pedir = (ator: Ator, rondaId: string, pavimentoId: string) =>
      pacoteDoPavimento(ator, rondaId, pavimentoId).then(
        () => "ok",
        (erro: Error) => erro.message,
      );
    const respostas = [
      await pedir(soNoAnexo.ator, e.rondaId, e.terreo),
      await pedir(soNoAnexo.ator, e.rondaId, randomUUID()),
      await pedir(soNoAnexo.ator, randomUUID(), e.terreoDoAnexo),
      await pedir(soNoAnexo.ator, e.rondaId, outra.terreo),
      await pedir(soNoAnexo.ator, outra.rondaId, outra.terreo),
      await pedir(soNoAnexo.ator, "torto", e.terreo),
    ];
    expect(respostas).toEqual(respostas.map(() => RECARREGUE));
    // No prédio dela, sim; e só o que é de lá.
    const dela = await pacoteDoPavimento(
      soNoAnexo.ator,
      e.rondaId,
      e.terreoDoAnexo,
    );
    expect(dela.equipamentos.map((q) => q.id)).toEqual([e.doAnexo]);
    // Quem vê a ronda e não inspeciona não leva o pacote.
    const soVe = await pessoa(e, ["rondas.ver"], e.sede);
    expect(await pedir(soVe.ator, e.rondaId, e.terreo)).toMatch(/permissão/i);
  });

  describe("a inspeção que volta na fila", () => {
    let t: Empresa;
    let pacote: PacoteDoPavimento;
    beforeAll(async () => {
      t = await empresa();
      pacote = await pacoteDoPavimento(t.ator, t.rondaId, t.terreo);
    }, 120_000);

    it("entra uma vez; o mesmo pedido de novo responde igual, mesmo depois de vencer", async () => {
      const p = daFila(pacote, t.ids[0]);
      const salva = await salvarInspecao(t.ator, p, ip);
      expect(await salvarInspecao(t.ator, p, ip)).toEqual(salva);
      expect(await gravadas(t.ator, t.ids[0])).toBe(1);
      // A resposta se perdeu e a fila tenta de novo no nono dia: o pedido que
      // já entrou responde igual, mesmo com o pacote vencido. Um pedido NOVO
      // do mesmo pacote, nessa hora, é recusado.
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.now() + 9 * 24 * 3_600_000);
        expect(await salvarInspecao(t.ator, p, ip)).toEqual(salva);
        expect(
          await codigo(() =>
            salvarInspecao(t.ator, daFila(pacote, t.ids[1]), ip),
          ),
        ).toBe("pacote_vencido");
      } finally {
        vi.useRealTimers();
      }
      expect(await gravadas(t.ator, t.ids[0])).toBe(1);
    });

    it("pacote de um pavimento não serve para equipamento de outro", async () => {
      const doAndar = await pacoteDoPavimento(t.ator, t.rondaId, t.andar);
      const comOutro = daFila(pacote, t.ids[1], {
        pacote: daFila(doAndar, t.doAndar).pacote,
      });
      expect(await codigo(() => salvarInspecao(t.ator, comOutro, ip))).toBe(
        "saiu_da_ronda",
      );
      expect(await gravadas(t.ator, t.ids[1])).toBe(0);
    });

    it("pacote mexido, vencido ou de outra ronda é recusado com código, sem gravar", async () => {
      const alvo = t.ids[1];
      const com = (mais: Partial<NonNullable<PedidoDeInspecao["pacote"]>>) =>
        daFila(pacote, alvo, {
          pacote: { ...daFila(pacote, alvo).pacote, ...mais } as NonNullable<
            PedidoDeInspecao["pacote"]
          >,
        });
      const depois = new Date(
        Date.parse(pacote.valeAte) + 60_000,
      ).toISOString();
      const velho = await pacoteDoPavimento(
        t.ator,
        t.rondaId,
        t.terreo,
        new Date(Date.now() - (DIAS_DA_FILA * 24 + 1) * 3_600_000),
      );
      const outraRonda = await pacoteDoPavimento(
        outra.ator,
        outra.rondaId,
        outra.terreo,
      );
      for (const [caso, pedido] of [
        ["selo trocado", com({ selo: "0".repeat(64) })],
        // Esticar a validade no aparelho invalida o selo.
        ["validade esticada", com({ valeAte: depois })],
        ["saída adiantada", com({ saiuEm: new Date().toISOString() })],
        ["outro pavimento", com({ pavimentoId: randomUUID() })],
        [
          "começou depois de vencer",
          daFila(pacote, alvo, { comecouEm: depois }),
        ],
        ["chegou depois de 7 dias", daFila(velho, alvo)],
        [
          "selo de outra ronda",
          daFila(pacote, alvo, {
            pacote: {
              ...daFila(pacote, alvo).pacote,
              selo: outraRonda.selo,
            } as NonNullable<PedidoDeInspecao["pacote"]>,
          }),
        ],
      ] as const) {
        expect([
          caso,
          await codigo(() => salvarInspecao(t.ator, pedido, ip)),
        ]).toEqual([caso, "pacote_vencido"]);
      }
      expect(await gravadas(t.ator, alvo)).toBe(0);
      // No limite ainda entra: começou no último instante da validade.
      await salvarInspecao(
        t.ator,
        daFila(pacote, alvo, { comecouEm: pacote.valeAte }),
        ip,
      );
    });

    it("a fila de uma conta não entra por outra", async () => {
      const colega = await pessoa(
        t,
        ["rondas.ver", "rondas.inspecionar"],
        t.sede,
      );
      const erro = await salvarInspecao(
        colega.ator,
        daFila(pacote, t.ids[2]),
        ip,
      ).catch((x: unknown) => x);
      expect(recusaDaFila(erro)).toEqual({
        recusa: "outra_conta",
        erro: OUTRA_CONTA,
      });
      expect(await gravadas(t.ator, t.ids[2])).toBe(0);
      // Com o pacote dela, entra.
      const dela = await pacoteDoPavimento(colega.ator, t.rondaId, t.terreo);
      expect(dela.chaveLocal).not.toBe(pacote.chaveLocal);
      await salvarInspecao(colega.ator, daFila(dela, t.ids[2]), ip);
    });

    it("item reprovado sem foto não entra pela fila", async () => {
      const u = await empresa();
      const p = await pacoteDoPavimento(u.ator, u.rondaId, u.terreo);
      const pedido = daFila(p, u.ids[0]);
      pedido.respostas[0] = {
        itemId: pedido.respostas[0].itemId,
        resposta: "nao_conforme",
      };
      const erro = await salvarInspecao(u.ator, pedido, ip).catch(
        (x: unknown) => x,
      );
      expect(recusaDaFila(erro)).toEqual({
        recusa: "recusada",
        erro: "Tire uma foto do problema.",
      });
      expect(await gravadas(u.ator, u.ids[0])).toBe(0);
    });

    it("o que mudou entre a ida e a volta responde com o código certo", async () => {
      const u = await empresa();
      const colega = await pessoa(
        u,
        ["rondas.ver", "rondas.inspecionar"],
        u.sede,
      );
      const meu = await pacoteDoPavimento(u.ator, u.rondaId, u.terreo);
      const dela = await pacoteDoPavimento(colega.ator, u.rondaId, u.terreo);

      // Outra pessoa inspecionou antes: vale a que chegou primeiro.
      const primeira = daFila(dela, u.ids[0]);
      await salvarInspecao(colega.ator, primeira, ip);
      const erro = await salvarInspecao(
        u.ator,
        daFila(meu, u.ids[0]),
        ip,
      ).catch((x: unknown) => x);
      const recusada = recusaDaFila(erro);
      expect(recusada).toMatchObject({
        recusa: "ja_inspecionado",
        inspecaoId: primeira.id,
      });
      // Quem não vê nomes não ganha o nome pela fila.
      expect(Object.keys(recusada ?? {}).sort()).toEqual([
        "erro",
        "inspecaoId",
        "recusa",
      ]);

      // Mesmo id com outro conteúdo.
      expect(
        await codigo(() =>
          salvarInspecao(colega.ator, { ...primeira, observacao: "outra" }, ip),
        ),
      ).toBe("ja_gravada");

      // Retirado de uso enquanto a pessoa estava sem sinal.
      await comoDono(
        "update equipamento set situacao = 'retirado' where id = $1",
        [u.ids[1]],
      );
      expect(
        await codigo(() => salvarInspecao(u.ator, daFila(meu, u.ids[1]), ip)),
      ).toBe("saiu_da_ronda");

      // Perdeu a permissão no prédio.
      await comoDono("delete from atribuicao_cargo where membro_id = $1", [
        colega.membroId,
      ]);
      const semCargo = await carregarContextoDaEmpresa(colega.ator.usuarioId);
      expect(
        await codigo(() =>
          salvarInspecao(
            semCargo?.ator ?? colega.ator,
            daFila(dela, u.ids[2]),
            ip,
          ),
        ),
      ).toBe("sem_permissao");

      // A ronda fechou: o mês virou.
      await comoDono("update ronda set mes = $2 where id = $1", [
        u.rondaId,
        somarAoMes(mesDe(hojeDasRondas()), -1),
      ]);
      expect(
        await codigo(() => salvarInspecao(u.ator, daFila(meu, u.ids[2]), ip)),
      ).toBe("ronda_fechada");
      expect(await gravadas(u.ator, u.ids[2])).toBe(0);
      // E o pacote dessa ronda não sai mais.
      expect(
        await codigo(() => pacoteDoPavimento(u.ator, u.rondaId, u.terreo)),
      ).toBe("ronda_fechada");
    });

    it("id que já é de outra empresa, ou de colega: recusa definitiva e igual", async () => {
      const u = await empresa();
      const colega = await pessoa(
        u,
        ["rondas.ver", "rondas.inspecionar"],
        u.sede,
      );
      const meu = await pacoteDoPavimento(u.ator, u.rondaId, u.terreo);
      const dela = await pacoteDoPavimento(colega.ator, u.rondaId, u.terreo);
      // Uma inspeção gravada na OUTRA empresa e uma da colega.
      const deFora = daFila(
        await pacoteDoPavimento(outra.ator, outra.rondaId, outra.terreo),
        outra.ids[2],
      );
      await salvarInspecao(outra.ator, deFora, ip);
      const daColega = daFila(dela, u.ids[0]);
      await salvarInspecao(colega.ator, daColega, ip);

      const respostas = [];
      for (const id of [deFora.id, daColega.id]) {
        const erro = await salvarInspecao(
          u.ator,
          daFila(meu, u.ids[1], { id }),
          ip,
        ).catch((x: unknown) => x);
        // Recusa, não exceção: a fila não tenta de novo.
        respostas.push(recusaDaFila(erro));
      }
      expect(respostas[0]).toEqual({ recusa: "id_recusado", erro: RECARREGUE });
      expect(respostas[1]).toEqual(respostas[0]);
      expect(await gravadas(u.ator, u.ids[1])).toBe(0);
      // Com id novo, o mesmo pedido entra.
      await salvarInspecao(u.ator, daFila(meu, u.ids[1]), ip);
    });

    it("pedir pacotes em laço tem freio por pessoa", async () => {
      const u = await empresa();
      const colega = await pessoa(
        u,
        ["rondas.ver", "rondas.inspecionar"],
        u.sede,
      );
      const { limite } = REGRAS.pacotesDaRonda;
      for (let i = 0; i < limite; i++) {
        await pacoteDoPavimento(u.ator, u.rondaId, u.terreo);
      }
      const erro = await pacoteDoPavimento(u.ator, u.rondaId, u.terreo).catch(
        (x: unknown) => x,
      );
      expect(recusaDaFila(erro)).toMatchObject({
        recusa: "muitos_pacotes",
        erro: expect.stringMatching(/Tente de novo em \d+ minutos?\.$/),
      });
      // O freio é de quem pediu: a colega leva o dela, e a inspeção segue.
      const dela = await pacoteDoPavimento(colega.ator, u.rondaId, u.terreo);
      await salvarInspecao(colega.ator, daFila(dela, u.ids[0]), ip);
      // Quem não pode pedir não gasta vaga de ninguém e ouve o de sempre.
      const soVe = await pessoa(u, ["rondas.ver"], u.sede);
      expect(
        await codigo(() => pacoteDoPavimento(soVe.ator, u.rondaId, u.terreo)),
      ).toBe("sem_permissao");
    }, 120_000);

    it("falha que não é recusa não vira código: a fila tenta de novo", () => {
      expect(recusaDaFila(new Error("conexão caiu"))).toBeNull();
      expect(recusaDaFila(new TypeError("fetch failed"))).toBeNull();
    });
  });

  describe("as ações, com a sessão do pedido", () => {
    let t: Empresa;
    beforeAll(async () => {
      t = await empresa();
    }, 120_000);

    it("sessão vencida ou senha por trocar: código, sem redirecionar", async () => {
      for (const atual of [
        null,
        { user: { id: t.ator.usuarioId, trocarSenha: true } },
      ]) {
        sessaoDe.atual = atual;
        sessaoDe.redirecionou = 0;
        expect(
          await acoes.pacoteDoPavimento(t.rondaId, t.terreo),
        ).toMatchObject({
          recusa: "sessao_vencida",
        });
        expect(
          await acoes.enviarDaFila({ id: randomUUID() } as PedidoDeInspecao),
        ).toMatchObject({ recusa: "sessao_vencida" });
        expect(sessaoDe.redirecionou).toBe(0);
      }
    });

    it("com sessão: o pacote sai, a fila entra, e sem pacote no pedido não entra", async () => {
      sessaoDe.atual = { user: { id: t.ator.usuarioId } };
      const resposta = await acoes.pacoteDoPavimento(t.rondaId, t.terreo);
      if (!("feito" in resposta)) throw new Error("sem pacote");
      const pedido = daFila(resposta.feito, t.ids[0]);
      expect(await acoes.enviarDaFila(pedido)).toMatchObject({
        feito: { id: pedido.id, codigo: "EXT-001" },
      });
      const { pacote: _fora, ...semPacote } = daFila(resposta.feito, t.ids[1]);
      expect(await acoes.enviarDaFila(semPacote)).toMatchObject({
        recusa: "pacote_vencido",
        erro: PACOTE_VENCIDO,
      });
      expect(await gravadas(t.ator, t.ids[1])).toBe(0);
      // Pedido que não é objeto, e conta sem empresa.
      expect(
        await acoes.enviarDaFila(null as unknown as PedidoDeInspecao),
      ).toMatchObject({ recusa: "recusada" });
      const semEmpresa = await criarContaConfirmada(emailAleatorio(), SENHA);
      usuarios.push(semEmpresa.id);
      sessaoDe.atual = { user: { id: semEmpresa.id } };
      expect(await acoes.pacoteDoPavimento(t.rondaId, t.terreo)).toMatchObject({
        recusa: "sem_permissao",
      });
    });

    it("id recusado: código na fila, a frase de sempre na tela com sinal", async () => {
      const u = await empresa();
      sessaoDe.atual = { user: { id: u.ator.usuarioId } };
      const resposta = await acoes.pacoteDoPavimento(u.rondaId, u.terreo);
      if (!("feito" in resposta)) throw new Error("sem pacote");
      const deFora = daFila(
        await pacoteDoPavimento(outra.ator, outra.rondaId, outra.terreo),
        outra.ids[1],
      );
      await salvarInspecao(outra.ator, deFora, ip);
      const pedido = daFila(resposta.feito, u.ids[0], { id: deFora.id });
      expect(await acoes.enviarDaFila(pedido)).toEqual({
        recusa: "id_recusado",
        erro: RECARREGUE,
      });
      vi.spyOn(sessao, "exigirContexto").mockResolvedValueOnce(
        (await carregarContextoDaEmpresa(u.ator.usuarioId)) as never,
      );
      const { pacote: _fora, ...comSinal } = pedido;
      const naTela = await acoes.salvarInspecao(comSinal);
      expect(naTela.erro).toBe(RECARREGUE);
      expect(naTela.campos).toBeUndefined();
    });

    it("ronda fechada pela fila já diz onde salvar no mês novo", async () => {
      const u = await empresa();
      sessaoDe.atual = { user: { id: u.ator.usuarioId } };
      sessaoDe.redirecionou = 0;
      const resposta = await acoes.pacoteDoPavimento(u.rondaId, u.terreo);
      if (!("feito" in resposta)) throw new Error("sem pacote");
      const mesPassado = somarAoMes(mesDe(hojeDasRondas()), -1);
      await comoDono("update ronda set mes = $2 where id = $1", [
        u.rondaId,
        mesPassado,
      ]);
      const volta = await acoes.enviarDaFila(daFila(resposta.feito, u.ids[0]));
      expect(volta).toMatchObject({ recusa: "ronda_fechada" });
      // A ronda do mês nasce na hora; e ninguém foi buscar a sessão de novo.
      expect(sessaoDe.redirecionou).toBe(0);
      if (!("rondaNova" in volta) || !volta.rondaNova) {
        throw new Error("sem a ronda do mês novo");
      }
      expect(volta.rondaNova.mes).toBe(mesDe(hojeDasRondas()));
      expect(volta.rondaNova.id).not.toBe(u.rondaId);
    });
  });
});
