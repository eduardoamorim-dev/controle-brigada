import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import {
  apagarUsuarios,
  auditoriaComData,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { CATEGORIAS_DE_PLACA } from "@/modulos/equipamentos/atributos";
import {
  adicionarEquipamentos,
  editarEquipamento,
} from "@/modulos/equipamentos/cadastro";
import { historicoDoEquipamento } from "@/modulos/equipamentos/consulta";
import { moverEquipamentos } from "@/modulos/equipamentos/operacoes";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import {
  arvoreDaEdificacao,
  estruturaDaEmpresa,
} from "@/modulos/estrutura/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
  moverEdificacao,
  renomearEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { criarLocais, editarLocal } from "@/modulos/estrutura/locais";
import { local } from "@/modulos/estrutura/schema";
import { arquivarUnidade, criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { EMPRESA_OCUPADA } from "@/modulos/organizacoes/regra";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { atrasado, virarOMes } from "./ciclo";
import * as consulta from "./consulta";
import * as distribuicao from "./distribuicao";
import { descartarSoltas, enviarFoto, lerFoto } from "./fotos";
import { type PedidoDeInspecao, salvarInspecao } from "./inspecao";
import * as justificativas from "./justificativas";
import * as modelos from "./modelos";
import * as ncs from "./ncs";
import * as pendencias from "./pendencias";
import * as planejamento from "./planejamento";
import { hojeDasRondas, MOTIVOS_SEM_ACESSO, mesDe, somarAoMes } from "./regras";
import { inspecao, naoConformidade, ronda } from "./schema";

vi.mock("server-only", () => ({}));
// As fotos dos testes vão para uma pasta temporária, não para a do projeto.
vi.mock("@/modulos/armazenamento/armazenamento", async (original) => {
  const real =
    await original<typeof import("@/modulos/armazenamento/armazenamento")>();
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const pasta = mkdtempSync(`${tmpdir()}/fotos-`);
  return { ...real, armazenamento: () => real.emDisco(pasta) };
});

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
  return { predio: id, terreo: terreo.id };
}

/** Uma empresa com um prédio e dois extintores. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Rondas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const predio = await novoPredio(ator, matriz.id, "Sede");
  const { ids } = await adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 2,
      codigo: "EXT-001",
      localId: predio.terreo,
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  return { ator, unidadeId: matriz.id, ...predio, ids };
}

async function pessoa(
  dono: Ator,
  permissoes: string[],
  unidadeId: string,
  edificacaoId?: string,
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

const programar = (e: { ator: Ator; unidadeId: string }) =>
  planejamento.criarProgramacoes(
    e.ator,
    {
      tipos: ["extintor"],
      unidadeId: e.unidadeId,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );

const rondaDe = async (ator: Ator) =>
  (await consulta.listarRondas(ator)).rondas[0];

/** Todas conformes, menos as que se disser. */
async function pedido(
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
  ruins: string[] = [],
): Promise<PedidoDeInspecao> {
  const tela = await consulta.telaDeInspecao(ator, rondaId, equipamentoId);
  if (!tela) throw new Error("sem tela");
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
  return {
    id: randomUUID(),
    rondaId,
    equipamentoId,
    checklistVersao: tela.checklistVersao,
    comecouEm: new Date().toISOString(),
    aberta: "lista",
    respostas,
  };
}

async function recusa(acao: () => unknown) {
  try {
    await acao();
  } catch (erro) {
    return (erro as Error).message;
  }
  throw new Error("deveria ter recusado");
}

const ncsDe = (ator: Ator) =>
  comContexto(ator, (tx) =>
    tx.select().from(naoConformidade).orderBy(naoConformidade.numero),
  );

describe("planejar", () => {
  it("cria a ronda do mês uma vez e não deixa repetir o tipo", async () => {
    const e = await empresa();
    expect(await programar(e)).toMatchObject({ rondas: 1 });
    expect(await recusa(() => programar(e))).toBe("Já está na programação.");
    await virarOMes(e.ator.organizacaoId);
    const { rondas } = await consulta.listarRondas(e.ator);
    expect(rondas).toHaveLength(1);
    expect(rondas[0]).toMatchObject({ total: 2, resolvidos: 0 });
  });

  it("precisa da permissão na unidade", async () => {
    const e = await empresa();
    const zelador = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.planejar"],
      e.unidadeId,
      e.predio,
    );
    expect(await recusa(() => programar({ ...e, ator: zelador }))).toMatch(
      "permissão",
    );
  });
});

describe("inspecionar", () => {
  it("salva uma vez, abre a não-conformidade crítica e responde o reenvio", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]);
    const salva = await salvarInspecao(e.ator, p, ip);
    expect(salva.naoConformidades).toEqual([1]);
    expect(await salvarInspecao(e.ator, p, ip)).toEqual(salva);
    expect(
      await recusa(() =>
        salvarInspecao(e.ator, { ...p, observacao: "outra" }, ip),
      ),
    ).toMatch("já foi gravado");
    const [nc] = await ncsDe(e.ator);
    expect(nc).toMatchObject({ gravidade: "alta", itemId: "ext-lacre" });
    expect(await rondaDe(e.ator)).toMatchObject({
      resolvidos: 1,
      comProblema: 1,
    });
  });

  it("vale a primeira; inspecionar de novo pede motivo e soma na mesma NC", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    await salvarInspecao(
      e.ator,
      await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]),
      ip,
    );
    const outra = await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]);
    expect(await recusa(() => salvarInspecao(e.ator, outra, ip))).toMatch(
      "já inspecionou este",
    );
    const salva = await salvarInspecao(
      e.ator,
      { ...outra, motivoDeRefazer: "Conferir de novo" },
      ip,
    );
    expect(salva.naoConformidades).toEqual([1]);
    expect(await ncsDe(e.ator)).toHaveLength(1);
    const todas = await comContexto(e.ator, (tx) => tx.select().from(inspecao));
    expect(todas.filter((i) => !i.substituidaPor)).toHaveLength(1);
    // O banco não deixa mexer nas respostas de uma inspeção salva.
    await expect(
      comContexto(e.ator, (tx) =>
        tx.execute(sql`update inspecao set nao_conformes = 0`),
      ),
    ).rejects.toThrow();
  });

  it("não aceita foto de outra pessoa nem resposta faltando", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const colega = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.inspecionar"],
      e.unidadeId,
      e.predio,
    );
    const p = await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]);
    expect(await recusa(() => salvarInspecao(colega, p, ip))).toBe(
      "Uma foto não chegou. Tire outra.",
    );
    expect(await ncsDe(e.ator)).toHaveLength(0);
    expect(
      await recusa(() =>
        salvarInspecao(e.ator, { ...p, respostas: p.respostas.slice(1) }, ip),
      ),
    ).toBe("Responda todas as perguntas.");
  });

  it("a falha não crítica espera o chefe, que abre ou deixa registrada", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0], [
      "ext-placa",
      "ext-quadro",
    ]);
    await salvarInspecao(e.ator, p, ip);
    const antes = await consulta.esperandoVoce(e.ator, rondaId);
    expect(antes.falhas.map((f) => f.itemId)).toEqual([
      "ext-placa",
      "ext-quadro",
    ]);
    await pendencias.abrirDaInspecao(
      e.ator,
      { inspecaoId: p.id, itemId: "ext-placa" },
      ip,
    );
    await pendencias.dispensarFalha(
      e.ator,
      { inspecaoId: p.id, itemId: "ext-quadro" },
      ip,
    );
    expect((await consulta.esperandoVoce(e.ator, rondaId)).falhas).toEqual([]);

    // Quem só vê não-conformidades abre a foto da que veio da inspeção.
    const soNc = await pessoa(
      e.ator,
      ["nao_conformidades.ver"],
      e.unidadeId,
      e.predio,
    );
    const [nc] = await ncsDe(e.ator);
    const ficha = await consulta.fichaDaNaoConformidade(soNc, nc.id);
    expect(ficha?.fotos).toHaveLength(1);
    expect(await lerFoto(soNc, ficha?.fotos[0].id ?? "")).not.toBeNull();
  });
});

describe("sem acesso", () => {
  it("conta como resolvido só depois de aceito, por outra pessoa", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const colega = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.inspecionar", "rondas.aceitar_justificativa"],
      e.unidadeId,
      e.predio,
    );
    const id = randomUUID();
    await justificativas.registrarSemAcesso(
      colega,
      {
        id,
        rondaId,
        equipamentoId: e.ids[0],
        motivo: "porta_trancada",
        fotoIds: [await tirarFoto(colega, e.ids[0])],
      },
      ip,
    );
    expect(await rondaDe(e.ator)).toMatchObject({
      resolvidos: 0,
      esperando: 1,
    });
    expect(
      await recusa(() =>
        justificativas.responderJustificativa(
          colega,
          { id, aceitar: true },
          ip,
        ),
      ),
    ).toMatch("Outra pessoa");
    await justificativas.responderJustificativa(
      e.ator,
      { id, aceitar: true },
      ip,
    );
    expect(await rondaDe(e.ator)).toMatchObject({ resolvidos: 1 });
  });
});

describe("não-conformidade", () => {
  it("anda da abertura à reabertura, e o responsável conta o que fez", async () => {
    const e = await empresa();
    const zelador = await pessoa(
      e.ator,
      ["nao_conformidades.ver"],
      e.unidadeId,
      e.predio,
    );
    const equipamentoId = e.ids[0];
    const { id } = await ncs.abrirNaoConformidade(
      e.ator,
      {
        equipamentoId,
        titulo: "Suporte solto",
        fotoIds: [await tirarFoto(e.ator, equipamentoId)],
      },
      ip,
    );
    const hoje = hojeEmBrasilia();
    await ncs.definirResponsavel(
      e.ator,
      { id, versao: 1, responsavelId: zelador.membroId, prazo: hoje },
      ip,
    );
    await ncs.registrarAndamento(
      zelador,
      { id, versao: 2, texto: "Parafuso trocado" },
      ip,
    );
    const concluir = (ator: Ator, fotoIds: string[]) =>
      ncs.concluir(
        ator,
        {
          id,
          versao: 3,
          conclusao: "resolvido",
          texto: "Feito",
          fotoIds,
        },
        ip,
      );
    expect(await recusa(() => concluir(zelador, [randomUUID()]))).toMatch(
      "permissão",
    );
    await concluir(e.ator, [await tirarFoto(e.ator, equipamentoId)]);
    await ncs.reabrir(
      e.ator,
      { id, versao: 4, porque: "Voltou a soltar", prazo: hoje },
      ip,
    );
    const ficha = await consulta.fichaDaNaoConformidade(e.ator, id);
    expect(ficha).toMatchObject({ situacao: "em_atendimento", numero: 1 });
    expect(ficha?.andamentos.map((a) => a.acao)).toEqual([
      "aberta",
      "responsavel",
      "andamento",
      "concluida",
      "reaberta",
    ]);
    // O texto digitado não vai para a auditoria.
    const { rows } = await comContexto(e.ator, (tx) =>
      tx.execute(sql`select dados::text as d from auditoria`),
    );
    expect(JSON.stringify(rows)).not.toMatch(/Parafuso|Voltou|Suporte/);
  });
});

describe("distribuir", () => {
  it("o primeiro a pegar o pavimento leva", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const fazem = ["rondas.ver", "rondas.inspecionar"];
    const um = await pessoa(e.ator, fazem, e.unidadeId, e.predio);
    const dois = await pessoa(e.ator, fazem, e.unidadeId, e.predio);
    const chave = { rondaId, pavimentoId: e.terreo };
    await distribuicao.pegarPavimento(um, chave, ip);
    expect(
      await recusa(() => distribuicao.pegarPavimento(dois, chave, ip)),
    ).toMatch("Outra pessoa");
    const tela = await consulta.telaDaRonda(um, rondaId, { meus: true });
    expect(tela && "grupos" in tela && tela.grupos[0]).toMatchObject({
      meu: true,
      total: 2,
    });
    await distribuicao.deixarPavimento(um, chave, ip);
    // Quem inspeciona num pavimento deixado livre passa a ser quem o faz.
    await salvarInspecao(dois, await pedido(dois, rondaId, e.ids[0]), ip);
    const depois = await consulta.telaDaRonda(dois, rondaId, { meus: true });
    expect(depois && "grupos" in depois && depois.grupos[0].meu).toBe(true);
  });
});

describe("outra empresa e outro prédio", () => {
  it("nada se vê nem se muda", async () => {
    const a = await empresa();
    const b = await empresa();
    await programar(a);
    const { id: rondaId } = await rondaDe(a.ator);
    const p = await pedido(a.ator, rondaId, a.ids[0], ["ext-lacre"]);
    await salvarInspecao(a.ator, p, ip);
    const [nc] = await ncsDe(a.ator);
    const fotoId = p.respostas.flatMap((r) => r.fotoIds ?? [])[0];

    expect(await consulta.telaDaRonda(b.ator, rondaId)).toBeNull();
    expect(await consulta.fichaDaNaoConformidade(b.ator, nc.id)).toBeNull();
    expect(await lerFoto(b.ator, fotoId)).toBeNull();
    expect(await lerFoto(a.ator, fotoId)).not.toBeNull();
    expect(await recusa(() => tirarFoto(b.ator, a.ids[0]))).toMatch(
      "disponível",
    );
    expect(
      await recusa(() =>
        salvarInspecao(b.ator, { ...p, id: randomUUID() }, ip),
      ),
    ).toMatch("disponível");

    // Mesma empresa, prédio que a pessoa não alcança.
    const anexo = await novoPredio(a.ator, a.unidadeId, "Anexo");
    const deFora = await pessoa(
      a.ator,
      ["rondas.ver", "rondas.inspecionar", "nao_conformidades.ver"],
      a.unidadeId,
      anexo.predio,
    );
    expect((await consulta.listarRondas(deFora)).rondas).toEqual([]);
    expect(await consulta.telaDaRonda(deFora, rondaId)).toBeNull();
    expect(await lerFoto(deFora, fotoId)).toBeNull();
    expect((await consulta.listarNaoConformidades(deFora)).itens).toEqual([]);
  });
});

describe("foto sem uso", () => {
  it("perde o arquivo depois de 7 dias", async () => {
    const e = await empresa();
    const id = await tirarFoto(e.ator, e.ids[0]);
    const { organizacaoId } = e.ator;
    expect(await descartarSoltas(organizacaoId)).toBe(0);
    const depois = (dias: number) =>
      new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
    // Dura o mesmo que o rascunho no aparelho.
    expect(await descartarSoltas(organizacaoId, depois(6))).toBe(0);
    expect(await descartarSoltas(organizacaoId, depois(8))).toBe(1);
    expect(await lerFoto(e.ator, id)).toBeNull();
  });
});

describe("quem espera a virada de outro", () => {
  /** Uma ronda do mês passado por fechar, com a linha dela travada. */
  async function travada() {
    const e = await empresa();
    await programar(e);
    const { id } = await rondaDe(e.ator);
    const passado = somarAoMes(mesDe(hojeDasRondas()), -1);
    await comoDono(`update ronda set mes = '${passado}' where id = '${id}'`);
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    await dono.query("begin");
    await dono.query(`select 1 from ronda where id = '${id}' for update`);
    const { rows } = await dono.query("select pg_backend_pid() as pid");
    const prazos = { ...consulta.PRAZOS_DA_VIRADA };
    let solta = false;
    const soltar = async () => {
      if (solta) return;
      solta = true;
      await dono.query("rollback");
      await dono.end();
    };
    onTestFinished(async () => {
      Object.assign(consulta.PRAZOS_DA_VIRADA, prazos);
      await soltar();
    });
    /** Até a primeira virada estar mesmo parada na linha travada. */
    const parada = async () => {
      const olheiro = new Client({ connectionString: urlDoDono() });
      await olheiro.connect();
      try {
        await vi.waitFor(
          async () => {
            const presas = await olheiro.query(
              `select 1 from pg_stat_activity
                where ${rows[0].pid} = any(pg_blocking_pids(pid))`,
            );
            expect(presas.rowCount).toBeGreaterThan(0);
          },
          { timeout: 10_000, interval: 100 },
        );
      } finally {
        await olheiro.end();
      }
    };
    return { ...e, soltar, parada };
  }
  const recado = (p: Promise<unknown>) =>
    p.then(
      () => "fez",
      (e: Error) => e.message,
    );

  it("desiste no prazo, com o recado da fila", async () => {
    const e = await travada();
    consulta.PRAZOS_DA_VIRADA.espera = 1_000;
    const quemComecou = recado(consulta.porEmDia(e.ator));
    await e.parada();
    const antes = performance.now();
    expect(await recado(consulta.porEmDia(e.ator))).toBe(EMPRESA_OCUPADA);
    expect(performance.now() - antes).toBeLessThan(4_000);
    await e.soltar();
    expect(await quemComecou).toBe("fez");
  }, 20_000);

  it("virada velha deixa de ser compartilhada, e a travada é cancelada", async () => {
    const e = await travada();
    Object.assign(consulta.PRAZOS_DA_VIRADA, {
      espera: 60_000,
      vida: 100,
      consulta: 20_000,
    });
    const quemComecou = recado(consulta.porEmDia(e.ator));
    await e.parada();
    // Se ainda esperasse a primeira, ficaria até ela ser cancelada; por
    // conta própria, desiste no prazo da fila.
    const antes = performance.now();
    expect(await recado(consulta.porEmDia(e.ator))).toBe(EMPRESA_OCUPADA);
    expect(performance.now() - antes).toBeLessThan(12_000);
    expect(await quemComecou).toBe(EMPRESA_OCUPADA);
    await e.soltar();
    expect(await recado(consulta.porEmDia(e.ator))).toBe("fez");
  }, 45_000);
});

describe("volume", () => {
  it("lê e fecha uma ronda de 5 mil equipamentos em tempo de tela", async () => {
    // Estatística velha de propósito, como no meio de um dia cheio: feita com
    // outra empresa e sem a desta, que o banco estima então em uma linha. Foi
    // o que fazia o fechamento passar de 8 s.
    const autovacuum = (como: string) =>
      comoDono(
        ["equipamento", "equipamento_evento"]
          .map((t) => `alter table ${t} ${como}`)
          .join(";"),
      );
    await autovacuum("set (autovacuum_enabled = false)");
    onTestFinished(() => autovacuum("reset (autovacuum_enabled)"));
    const outra = await empresa();
    await comContexto(outra.ator, (tx) =>
      tx.execute(sql`insert into equipamento_evento
          (organizacao_id, equipamento_id, acao)
        select organizacao_id, id, 'movido' from equipamento`),
    );
    await comoDono("analyze equipamento, equipamento_evento");
    const e = await empresa();
    await criarLocais(
      e.ator,
      {
        edificacaoId: e.predio,
        paiId: null,
        tipo: "pavimento",
        nomes: Array.from({ length: 9 }, (_, n) => `${n + 1}º andar`),
      },
      ip,
    );
    const andares = await comContexto(e.ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, e.predio)),
    );
    for (let i = 0; i < 100; i++) {
      await adicionarEquipamentos(
        e.ator,
        {
          chave: randomUUID(),
          tipo: "extintor",
          quantidade: 50,
          codigo: `V${String(i).padStart(3, "0")}-001`,
          localId: andares[i % andares.length].id,
          atributos: { agente: "po_abc", carga: "6" },
        },
        ip,
      );
    }
    for (let n = 0; n < 19; n++) {
      const anexo = await novoPredio(e.ator, e.unidadeId, `Anexo ${n}`);
      await cadastrar(e.ator, anexo.terreo, `A${n}-001`);
    }
    // Histórico de serviços e movimentos, que o fechamento consulta.
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into equipamento_evento
          (organizacao_id, equipamento_id, acao, dados)
        select organizacao_id, id, a.acao, '{}'::jsonb from equipamento,
          (values ('manutencao'), ('voltou_da_manutencao'), ('servico'),
                  ('movido')) as a(acao)`),
    );
    await programar(e);
    const { id } = await rondaDe(e.ator);
    // Metade já inspecionada, gravada direto.
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into inspecao (id, organizacao_id, ronda_id,
          equipamento_id, edificacao_id, pavimento_id, checklist_versao,
          respostas, nao_conformes, ator_usuario_id, comecou_em, aberta, resumo)
        select gen_random_uuid(), organizacao_id, ${id}::uuid, id,
          edificacao_id, local_id, 1, '[]', 0, ${e.ator.usuarioId}, now(),
          'lista', 'x'
          from equipamento order by id limit 2500`),
    );
    const medir = async (
      nome: string,
      f: () => Promise<unknown>,
      limite = 4_000,
    ) => {
      const antes = performance.now();
      await f();
      const ms = Math.round(performance.now() - antes);
      console.log(`[volume] ${nome}: ${ms} ms`);
      expect(ms).toBeLessThan(limite);
    };
    await medir("lista", () => consulta.listarRondas(e.ator));
    await medir("tela", () => consulta.telaDaRonda(e.ator, id));
    await medir("progresso", () => consulta.progressoDaRonda(e.ator, id));
    // Sem ninguém esperando só na tarefa do dia 1º: quando ela falha, é a
    // primeira abertura da tela que paga este tempo.
    // Grava 7.500 linhas, e o banco confere chaves e índices em cada uma: 2 s
    // com a máquina livre, mais de 5 s ocupada. O limite pega a junção em laço
    // com os eventos, que leva mais de 10 s.
    await medir(
      "virar",
      () =>
        virarOMes(
          e.ator.organizacaoId,
          `${somarAoMes(mesDe(hojeDasRondas()), 1)}-05`,
        ),
      8_000,
    );
  }, 240_000);
});

describe("virar o mês", () => {
  it("fecha a lista como estava, abre a nova e pode rodar de novo", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    await salvarInspecao(e.ator, await pedido(e.ator, rondaId, e.ids[0]), ip);
    const proximo = somarAoMes(mesDe(hojeDasRondas()), 1);
    const dia = `${proximo}-05`;
    expect(await virarOMes(e.ator.organizacaoId, dia)).toEqual({
      fechadas: 1,
      criadas: 1,
      recuperadas: 0,
    });
    expect(await virarOMes(e.ator.organizacaoId, dia)).toEqual({
      fechadas: 0,
      criadas: 0,
      recuperadas: 0,
    });
    const { rows } = await comContexto(e.ator, (tx) =>
      tx.execute(sql`select resultado from ronda_item_fechado
        order by codigo`),
    );
    expect(rows.map((r) => r.resultado)).toEqual(["conforme", "pendente"]);
    const rondas = await comContexto(e.ator, (tx) => tx.select().from(ronda));
    expect(rondas).toHaveLength(2);
  });
});

describe("recusas que a tela distingue", () => {
  it("dizem o código no campo", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0]);
    const codigo = async (acao: () => unknown) => {
      try {
        await acao();
      } catch (erro) {
        return (erro as { campo?: string }).campo;
      }
    };
    await salvarInspecao(e.ator, p, ip);
    expect(
      await codigo(() => salvarInspecao(e.ator, { ...p, observacao: "x" }, ip)),
    ).toBe("ja_gravada");

    const outro = await pedido(e.ator, rondaId, e.ids[1]);
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`update equipamento set situacao = 'manutencao'
        where id = ${e.ids[1]}`),
    );
    expect(await codigo(() => salvarInspecao(e.ator, outro, ip))).toBe(
      "saiu_da_ronda",
    );
    expect(await consulta.rondaAbertaDe(e.ator, e.ids[0])).toMatchObject({
      id: rondaId,
    });
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`update ronda set fechada_em = now()`),
    );
    expect(await codigo(() => salvarInspecao(e.ator, outro, ip))).toBe(
      "ronda_fechada",
    );
  });
});

describe("checklist", () => {
  it("publica uma versão nova, e a antiga continua como era", async () => {
    const e = await empresa();
    const antes = await consulta.checklistDaEmpresa(e.ator, "extintor");
    if (!antes) throw new Error("sem checklist");
    const itens = antes.itens.filter((i) => i.id !== "ext-lacre");
    const revisao = await modelos.salvarRascunho(e.ator, {
      tipo: "extintor",
      revisao: 0,
      itens,
    });
    expect(
      await recusa(() =>
        modelos.salvarRascunho(e.ator, {
          tipo: "extintor",
          revisao: 0,
          itens,
        }),
      ),
    ).toMatch("mudou");
    expect(
      await modelos.publicar(e.ator, { tipo: "extintor", revisao }, ip),
    ).toBe(2);
    const depois = await consulta.checklistDaEmpresa(e.ator, "extintor");
    expect(depois?.itens).toHaveLength(9);
    expect(depois?.versoes.map((v) => v.versao)).toEqual([2, 1]);

    const novo = {
      ...itens[0],
      id: "nao_encontrado",
      pergunta: "Outra coisa?",
    };
    await modelos.salvarRascunho(e.ator, {
      tipo: "extintor",
      revisao: revisao + 1,
      itens: [...itens, novo],
    });
    const comNovo = await consulta.checklistDaEmpresa(e.ator, "extintor");
    expect(comNovo?.rascunho?.at(-1)?.id).not.toBe("nao_encontrado");
    expect(
      await recusa(() =>
        modelos.salvarRascunho(e.ator, {
          tipo: "extintor",
          revisao: revisao + 2,
          itens: [{ ...novo, vale: [{ campo: "cor", em: ["azul"] }] }],
        }),
      ),
    ).toBe("Escolha para quais vale.");
  });

  it("marca só a versão de fábrica, mesmo para quem não vê nomes", async () => {
    const e = await empresa();
    const antes = await consulta.checklistDaEmpresa(e.ator, "extintor");
    const revisao = await modelos.salvarRascunho(e.ator, {
      tipo: "extintor",
      revisao: 0,
      itens: antes?.itens.slice(1) ?? [],
    });
    await modelos.publicar(e.ator, { tipo: "extintor", revisao }, ip);
    const semNomes = await pessoa(
      e.ator,
      ["rondas.ver"],
      e.unidadeId,
      e.predio,
    );

    for (const ator of [e.ator, semNomes]) {
      const lista = await consulta.checklistDaEmpresa(ator, "extintor");
      expect(lista?.versoes.map((v) => [v.versao, v.padrao])).toEqual([
        [2, false],
        [1, true],
      ]);
      for (const [numero, padrao] of [
        [1, true],
        [2, false],
      ] as const) {
        expect(
          (await consulta.versaoDoChecklist(ator, "extintor", numero))?.padrao,
        ).toBe(padrao);
      }
    }
    const lida = await consulta.checklistDaEmpresa(semNomes, "extintor");
    expect(lida?.versoes.map((v) => v.por)).toEqual([undefined, undefined]);
    const comNome = await consulta.checklistDaEmpresa(e.ator, "extintor");
    expect(comNome?.versoes[0].por).toBeTruthy();
  });
});

const mesQueVem = (n = 1) => `${somarAoMes(mesDe(hojeDasRondas()), n)}-05`;

const sql1 = async (ator: Ator, consultaSql: ReturnType<typeof sql>) =>
  (await comContexto(ator, (tx) => tx.execute(consultaSql))).rows;

const fechados = (ator: Ator) =>
  sql1(
    ator,
    sql`select i.codigo, i.resultado, i.descricao, i.caminho
          from ronda_item_fechado i join ronda r on r.id = i.ronda_id
         order by r.mes, i.codigo`,
  );

async function cadastrar(ator: Ator, localId: string, codigo: string) {
  const { ids } = await adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 1,
      codigo,
      localId,
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  return ids[0];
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

describe("o que se grava uma vez", () => {
  it("o fechamento atrasado guarda a lista do fim do mês", async () => {
    const e = await empresa();
    await programar(e);
    const anexo = await novoPredio(e.ator, e.unidadeId, "Anexo");
    // Três coisas depois do fim do mês: um cadastro, uma retirada e uma
    // mudança de lugar.
    const depois = `${somarAoMes(mesDe(hojeDasRondas()), 1)}-02`;
    const novo = await cadastrar(e.ator, e.terreo, "EXT-003");
    await sql1(
      e.ator,
      sql`update equipamento set criado_em = ${depois} where id = ${novo}`,
    );
    await sql1(
      e.ator,
      sql`update equipamento set situacao = 'retirado' where id = ${e.ids[0]}`,
    );
    await sql1(
      e.ator,
      sql`update equipamento set edificacao_id = ${anexo.predio},
            local_id = ${anexo.terreo} where id = ${e.ids[1]}`,
    );
    const evento = (id: string, acao: string, dados: object | null) =>
      sql1(
        e.ator,
        sql`insert into equipamento_evento
              (organizacao_id, equipamento_id, acao, dados, criado_em)
            values (${e.ator.organizacaoId}, ${id}, ${acao},
              ${dados && JSON.stringify(dados)}::jsonb, ${depois})`,
      );
    await evento(e.ids[0], "retirado", { motivo: "outro" });
    await evento(e.ids[1], "movido", {
      de: { unidade: "Matriz", edificacao: "Sede", caminho: ["Térreo"] },
    });
    await virarOMes(e.ator.organizacaoId, mesQueVem());
    expect(await fechados(e.ator)).toEqual(
      ["EXT-001", "EXT-002"].map((codigo) => ({
        codigo,
        resultado: "pendente",
        descricao: "Pó ABC, 6 kg",
        caminho: ["Sede", "Térreo"],
      })),
    );
  });

  it("em manutenção não conta, nem com justificativa antiga", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const id = await semAcesso(e.ator, rondaId, e.ids[0]);
    await justificativas.responderJustificativa(
      e.ator,
      { id, aceitar: false, recado: "A chave está na portaria" },
      ip,
    );
    await sql1(
      e.ator,
      sql`update equipamento set situacao = 'manutencao' where id = ${e.ids[0]}`,
    );
    await sql1(
      e.ator,
      sql`insert into equipamento_evento
            (organizacao_id, equipamento_id, acao)
          values (${e.ator.organizacaoId}, ${e.ids[0]}, 'manutencao')`,
    );
    expect(await rondaDe(e.ator)).toMatchObject({ total: 1, manutencao: 1 });
    await virarOMes(e.ator.organizacaoId, mesQueVem());
    expect(await fechados(e.ator)).toMatchObject([{ codigo: "EXT-002" }]);
  });

  it("justificativa não se responde em ronda fechada nem depois de inspecionado", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const inspecionado = await semAcesso(e.ator, rondaId, e.ids[0]);
    const parada = await semAcesso(e.ator, rondaId, e.ids[1]);
    await salvarInspecao(e.ator, await pedido(e.ator, rondaId, e.ids[0]), ip);
    const aceitar = (id: string) => () =>
      justificativas.responderJustificativa(e.ator, { id, aceitar: true }, ip);
    expect(await recusa(aceitar(inspecionado))).toMatch("já foi inspecionado");
    await virarOMes(e.ator.organizacaoId, mesQueVem());
    expect(await recusa(aceitar(parada))).toMatch("fechou");
  });

  it("o mês em que ninguém abriu aparece, fechado como incompleto", async () => {
    const e = await empresa();
    await programar(e);
    await virarOMes(e.ator.organizacaoId, mesQueVem(3));
    const rondas = await sql1(
      e.ator,
      sql`select mes, fechada_em is null as aberta from ronda order by mes`,
    );
    expect(rondas.map((r) => r.aberta)).toEqual([false, false, false, true]);
    expect(await fechados(e.ator)).toHaveLength(6);
  });
});

describe("o que a revisão apontou", () => {
  it("falha comum já tratada não volta, e a achada de novo soma na aberta", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0], ["ext-placa"]);
    await salvarInspecao(e.ator, { ...p, abrirNc: ["ext-placa"] }, ip);
    const outra = await pedido(e.ator, rondaId, e.ids[0], ["ext-placa"]);
    await salvarInspecao(e.ator, { ...outra, motivoDeRefazer: "Conferir" }, ip);
    const [nc] = await ncsDe(e.ator);
    const ficha = await consulta.fichaDaNaoConformidade(e.ator, nc.id);
    expect(ficha?.andamentos.map((a) => a.acao)).toEqual([
      "aberta",
      "visto_de_novo",
    ]);
    expect(ficha?.fotos).toHaveLength(2);
    await ncs.concluir(
      e.ator,
      { id: nc.id, versao: nc.versao, conclusao: "engano", texto: "Estava lá" },
      ip,
    );
    expect((await consulta.esperandoVoce(e.ator, rondaId)).falhas).toEqual([]);
  });

  it("parar e planejar de novo no mesmo mês não trava a fila", async () => {
    const e = await empresa();
    const { ids } = await programar(e);
    await planejamento.pararProgramacao(e.ator, { id: ids[0] }, ip);
    expect(await programar(e)).toMatchObject({ rondas: 0 });
    expect(
      await comContexto(e.ator, (tx) => atrasado(tx, hojeDasRondas())),
    ).toBe(false);
  });

  it("'só uma vez' acaba com o mês, e tipo sem equipamento espera", async () => {
    const e = await empresa();
    const planejar = (tipos: string[]) =>
      planejamento.criarProgramacoes(
        e.ator,
        {
          tipos,
          unidadeId: e.unidadeId,
          edificacaoIds: null,
          repeticao: 0,
          dia: null,
        },
        ip,
      );
    expect(await planejar(["hidrante"])).toMatchObject({ rondas: 0 });
    // À espera de equipamento, a tela não entra na fila.
    expect(
      await comContexto(e.ator, (tx) => atrasado(tx, hojeDasRondas())),
    ).toBe(false);
    await planejar(["extintor"]);
    await sql1(
      e.ator,
      sql`update programacao set mes_inicial = ${somarAoMes(mesDe(hojeDasRondas()), -1)}`,
    );
    await planejar(["extintor"]);
    expect(await consulta.programacoes(e.ator)).toHaveLength(1);
  });
});

describe("ao mesmo tempo", () => {
  const fazem = ["rondas.ver", "rondas.inspecionar"];

  it("só um fica com o pavimento", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const um = await pessoa(e.ator, fazem, e.unidadeId, e.predio);
    const dois = await pessoa(e.ator, fazem, e.unidadeId, e.predio);
    const chave = { rondaId, pavimentoId: e.terreo };
    const r = await Promise.allSettled([
      distribuicao.pegarPavimento(um, chave, ip),
      distribuicao.pegarPavimento(dois, chave, ip),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("o mesmo envio duas vezes grava uma inspeção só", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]);
    const [a, b] = await Promise.all([
      salvarInspecao(e.ator, p, ip),
      salvarInspecao(e.ator, p, ip),
    ]);
    expect(b).toEqual(a);
    expect(await ncsDe(e.ator)).toHaveLength(1);
  });

  it("virar o mês durante o salvar: entra na lista guardada ou é recusada", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0]);
    const [salvar] = await Promise.allSettled([
      salvarInspecao(e.ator, p, ip),
      virarOMes(e.ator.organizacaoId, mesQueVem()),
    ]);
    const [primeiro] = await fechados(e.ator);
    expect(primeiro.resultado).toBe(
      salvar.status === "fulfilled" ? "conforme" : "pendente",
    );
  });
});

describe("leituras das telas", () => {
  it("inspeção salva, distribuição, filtros e checklists", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]);
    await salvarInspecao(e.ator, p, ip);
    const salva = await consulta.inspecaoSalva(e.ator, p.id);
    expect(salva).toMatchObject({ naoConformes: 1, podeRefazer: true });
    expect(salva?.itens.flatMap((i) => i.fotos)).toHaveLength(1);
    expect(await lerFoto(e.ator, "torto")).toBeNull();

    const colega = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.inspecionar"],
      e.unidadeId,
      e.predio,
    );
    const tela = await consulta.telaDeDistribuicao(e.ator, rondaId);
    const [predio] = tela?.edificacoes ?? [];
    expect(predio.pessoas.map((x) => x.id)).toContain(colega.membroId);
    await distribuicao.distribuir(
      e.ator,
      {
        rondaId,
        pavimentos: [{ pavimentoId: e.terreo, membroIds: [colega.membroId] }],
        nasOutras: true,
      },
      ip,
    );
    const dele = await rondaDe(colega);
    expect(dele).toMatchObject({
      seus: ["Térreo"],
      possoInspecionar: true,
    });
    const feitos = await consulta.telaDaRonda(colega, rondaId, {
      filtro: "feitos",
    });
    expect(feitos && "itens" in feitos && feitos.itens[0].inspecao?.id).toBe(
      p.id,
    );
    expect(feitos && "proximo" in feitos && feitos.proximo?.codigo).toBe(
      "EXT-002",
    );

    const achadas = async (filtros: object) =>
      (await consulta.listarNaoConformidades(e.ator, filtros)).itens.length;
    expect(await achadas({ busca: "lacre" })).toBe(1);
    expect(await achadas({ busca: "EXT-001", tipo: "extintor" })).toBe(1);
    expect(await achadas({ busca: "%" })).toBe(0);
    expect(await achadas({ tipo: "hidrante" })).toBe(0);
    expect(await achadas({ semResponsavel: true })).toBe(1);

    expect(await consulta.listarChecklists(colega)).toHaveLength(6);
    expect(await consulta.checklistDaEmpresa(colega, "extintor")).toMatchObject(
      { podeEditar: false, rascunho: null },
    );
    expect(
      (await consulta.versaoDoChecklist(colega, "extintor", 1))?.itens,
    ).toHaveLength(10);
  });
});

describe("o que a Sentinela apontou", () => {
  it("responsável sem acesso não conta, não fotografa, e concluída não aceita", async () => {
    const e = await empresa();
    const zelador = await pessoa(
      e.ator,
      ["nao_conformidades.ver"],
      e.unidadeId,
      e.predio,
    );
    const equipamentoId = e.ids[0];
    const { id } = await ncs.abrirNaoConformidade(
      e.ator,
      {
        equipamentoId,
        titulo: "Suporte solto",
        fotoIds: [await tirarFoto(e.ator, equipamentoId)],
      },
      ip,
    );
    await ncs.definirResponsavel(
      e.ator,
      {
        id,
        versao: 1,
        responsavelId: zelador.membroId,
        prazo: hojeEmBrasilia(),
      },
      ip,
    );
    await tirarFoto(zelador, equipamentoId);
    await comContexto(e.ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, zelador.membroId)),
    );
    const semNada = { ...zelador, concessoes: [] };
    expect(
      await recusa(() =>
        ncs.registrarAndamento(semNada, { id, versao: 2, texto: "Feito" }, ip),
      ),
    ).toMatch("disponível");
    expect(await recusa(() => tirarFoto(semNada, equipamentoId))).toMatch(
      "permissão",
    );
    await ncs.concluir(
      e.ator,
      { id, versao: 2, conclusao: "engano", texto: "Estava certo" },
      ip,
    );
    expect(await recusa(() => tirarFoto(zelador, equipamentoId))).toMatch(
      "permissão",
    );
  });

  it("o motivo é um texto da lista, também no banco", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const foto = await tirarFoto(e.ator, e.ids[0]);
    expect(
      await recusa(() =>
        justificativas.registrarSemAcesso(
          e.ator,
          {
            id: randomUUID(),
            rondaId,
            equipamentoId: e.ids[0],
            motivo: ["outro"],
            fotoIds: [foto],
          },
          ip,
        ),
      ),
    ).toBe("Escolha o motivo.");
    await semAcesso(e.ator, rondaId, e.ids[0]);
    await expect(
      comContexto(e.ator, (tx) =>
        tx.execute(sql`update justificativa set motivo = 'qualquer'`),
      ),
    ).rejects.toThrow();
  });

  it("só a versão vigente ou a recém-trocada, e o começo fica no mês", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const velho = await pedido(e.ator, rondaId, e.ids[0]);
    const publicar = async () => {
      const atual = await consulta.checklistDaEmpresa(e.ator, "extintor");
      if (!atual) throw new Error("sem checklist");
      const revisao = await modelos.salvarRascunho(e.ator, {
        tipo: "extintor",
        revisao: atual.revisao,
        itens: atual.itens,
      });
      await modelos.publicar(e.ator, { tipo: "extintor", revisao }, ip);
    };
    await publicar();
    await salvarInspecao(
      e.ator,
      { ...velho, comecouEm: "1990-01-01T00:00:00.000Z" },
      ip,
    );
    const [feita] = await sql1(e.ator, sql`select comecou_em from inspecao`);
    expect(String(feita.comecou_em) > "2020").toBe(true);
    await publicar();
    expect(
      await recusa(() =>
        salvarInspecao(
          e.ator,
          { ...velho, id: randomUUID(), equipamentoId: e.ids[1] },
          ip,
        ),
      ),
    ).toMatch("checklist mudou");
  });
});

describe("o que o revisor pediu", () => {
  it("planejar de novo mantém quem faz e a marca do que faltou", async () => {
    const e = await empresa();
    const { ids } = await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const colega = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.inspecionar"],
      e.unidadeId,
      e.predio,
    );
    await distribuicao.distribuir(
      e.ator,
      {
        rondaId,
        pavimentos: [{ pavimentoId: e.terreo, membroIds: [colega.membroId] }],
      },
      ip,
    );
    await planejamento.pararProgramacao(e.ator, { id: ids[0] }, ip);
    await programar(e);
    await virarOMes(e.ator.organizacaoId, mesQueVem());
    const [{ membros }] = await sql1(
      e.ator,
      sql`select p.membro_ids as membros from ronda_pavimento p
            join ronda r on r.id = p.ronda_id
           order by r.mes desc limit 1`,
    );
    expect(membros).toEqual([colega.membroId]);
    const [{ total }] = await sql1(
      e.ator,
      sql`select count(*)::int as total from equipamento_evento
           where acao = 'nao_inspecionado'`,
    );
    expect(total).toBe(2);
    // A ronda nova, da programação nova, lembra o que faltou na anterior.
    const [nova] = await sql1(
      e.ator,
      sql`select id from ronda order by mes desc limit 1`,
    );
    const tela = await consulta.telaDaRonda(e.ator, String(nova.id));
    expect(tela && "itens" in tela && tela.itens[0].naoFoiInspecionadoEm).toBe(
      mesDe(hojeDasRondas()),
    );
  });

  it("se o agente muda no meio, o recado diz que as perguntas mudaram", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const p = await pedido(e.ator, rondaId, e.ids[0]);
    await sql1(
      e.ator,
      sql`update equipamento set versao = versao + 1,
            atributos = jsonb_set(atributos, '{agente}', '"co2"')
          where id = ${e.ids[0]}`,
    );
    expect(
      await recusa(() =>
        salvarInspecao(e.ator, { ...p, equipamentoVersao: 1 }, ip),
      ),
    ).toMatch("perguntas deste equipamento mudaram");
  });

  it("quem só inspeciona não tem nada esperando, e a tela responde", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    await salvarInspecao(
      e.ator,
      await pedido(e.ator, rondaId, e.ids[0], ["ext-placa"]),
      ip,
    );
    await semAcesso(e.ator, rondaId, e.ids[1]);
    const colega = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.inspecionar"],
      e.unidadeId,
      e.predio,
    );
    expect(await consulta.esperandoVoce(colega, rondaId)).toEqual({
      justificativas: [],
      falhas: [],
    });
  });

  it("prédio renomeado e mudado de unidade depois do mês continua na lista dele", async () => {
    const e = await empresa();
    await programar(e);
    const depois = `${somarAoMes(mesDe(hojeDasRondas()), 1)}-02`;
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    await sql1(
      e.ator,
      sql`update edificacao set nome = 'Outro nome', unidade_id = ${filial}
           where id = ${e.predio}`,
    );
    const registrar = (acao: string, dados: object) =>
      auditoriaComData({
        organizacaoId: e.ator.organizacaoId,
        acao,
        alvoTipo: "edificacao",
        alvoId: e.predio,
        dados,
        quando: depois,
      });
    await registrar("edificacao.renomeada", { antes: "Sede" });
    await registrar("edificacao.movida", { de: e.unidadeId, para: filial });
    await virarOMes(e.ator.organizacaoId, mesQueVem());
    const lista = await fechados(e.ator);
    expect(lista.map((l) => [l.codigo, l.caminho])).toEqual([
      ["EXT-001", ["Sede", "Térreo"]],
      ["EXT-002", ["Sede", "Térreo"]],
    ]);
  });
});

describe("cada motivo de falta de acesso", () => {
  it("passa na regra do banco", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    for (const motivo of Object.keys(MOTIVOS_SEM_ACESSO)) {
      await justificativas.registrarSemAcesso(
        e.ator,
        {
          id: randomUUID(),
          rondaId,
          equipamentoId: e.ids[0],
          motivo,
          observacao: "Portão fechado",
          fotoIds: [await tirarFoto(e.ator, e.ids[0])],
        },
        ip,
      );
      await sql1(e.ator, sql`update justificativa set situacao = 'recusada'`);
    }
  });
});

// Daqui em diante, mover, renomear e editar são as operações de verdade. Só o
// relógio é arranjado: a ronda, a programação e os cadastros voltam um mês, e o
// que se faz hoje passa a ser "depois do fim do mês".
const mesPassado = (n = 1) => somarAoMes(mesDe(hojeDasRondas()), -n);

async function voltarUmMes(ator: Ator, meses = 1) {
  const mes = mesPassado(meses);
  const dia = `${mes}-02`;
  for (const comando of [
    sql`update ronda set mes = ${mes}`,
    sql`update programacao set mes_inicial = ${mes}, conferida_ate = null`,
    sql`update equipamento set criado_em = ${dia}`,
    sql`update edificacao set criado_em = ${dia}`,
  ]) {
    await sql1(ator, comando);
  }
}

/** O que só o dono do banco faz: o histórico não se altera pela aplicação. */
async function comoDono(comando: string) {
  const dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
  try {
    await dono.query(comando);
  } finally {
    await dono.end();
  }
}

/** Os eventos como eram antes de guardarem os ids. */
const semIds = (ator: Ator) =>
  comoDono(`update equipamento_evento set dados = dados
      - 'deLocalId' - 'paraLocalId' - 'deEdificacaoId' - 'paraEdificacaoId'
    where organizacao_id = '${ator.organizacaoId}'`);

async function predioDe(ator: Ator, id: string) {
  const achado = await arvoreDaEdificacao(ator, id);
  if (!achado) throw new Error("sem prédio");
  return achado.edificacao;
}

async function renomear(ator: Ator, id: string, nome: string) {
  const { versao } = await predioDe(ator, id);
  await renomearEdificacao(ator, id, { nome, versao }, ip);
}

async function mover(ator: Ator, id: string, localId: string) {
  const [{ versao }] = await sql1(
    ator,
    sql`select versao from equipamento where id = ${id}`,
  );
  await moverEquipamentos(
    ator,
    {
      chave: randomUUID(),
      itens: [{ id, versao: Number(versao) }],
      localId,
    },
    ip,
  );
}

const listaGuardada = (ator: Ator) =>
  sql1(
    ator,
    sql`select codigo, descricao, caminho, resultado,
               lugar_incerto as incerto, edificacao_id as predio
          from ronda_item_fechado order by codigo`,
  );

async function prepararSede() {
  const e = await empresa();
  await programar(e);
  const anexo = await novoPredio(e.ator, e.unidadeId, "Anexo");
  await voltarUmMes(e.ator);
  return { ...e, anexo };
}

describe.each([
  ["com os ids no evento", false],
  ["só com os nomes, evento antigo", true],
])("o lugar do fim do mês, %s", (_nome, antigo) => {
  const fechar = async (ator: Ator) => {
    if (antigo) await semIds(ator);
    await virarOMes(ator.organizacaoId);
    return listaGuardada(ator);
  };
  const daSede = (e: { predio: string }) =>
    ["EXT-001", "EXT-002"].map((codigo) => ({
      codigo,
      caminho: ["Sede", "Térreo"],
      resultado: "pendente",
      incerto: false,
      predio: e.predio,
    }));

  it("o prédio muda de unidade e o equipamento sai dele", async () => {
    const e = await prepararSede();
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const { versao } = await predioDe(e.ator, e.predio);
    await moverEdificacao(
      e.ator,
      e.predio,
      { unidadeId: filial, versao, confirmacao: "Sede" },
      ip,
    );
    await mover(e.ator, e.ids[0], e.anexo.terreo);
    expect(await fechar(e.ator)).toMatchObject(daSede(e));
  });

  it("o prédio é renomeado, o equipamento sai, e renomeado de novo", async () => {
    const e = await prepararSede();
    await renomear(e.ator, e.predio, "Sede B");
    await mover(e.ator, e.ids[0], e.anexo.terreo);
    await renomear(e.ator, e.predio, "Sede C");
    expect(await fechar(e.ator)).toMatchObject(daSede(e));
  });

  it("os nomes trocados não levam o item para outro prédio", async () => {
    const e = await prepararSede();
    const doAnexo = await cadastrar(e.ator, e.anexo.terreo, "ANX-001");
    await sql1(
      e.ator,
      sql`update equipamento set criado_em = ${`${mesPassado()}-02`}
           where id = ${doAnexo}`,
    );
    const galpao = await novoPredio(e.ator, e.unidadeId, "Galpão");
    await mover(e.ator, doAnexo, galpao.terreo);
    await renomear(e.ator, e.anexo.predio, "Antigo");
    await renomear(e.ator, e.predio, "Anexo");
    const [item] = await fechar(e.ator);
    expect(item).toMatchObject({
      codigo: "ANX-001",
      caminho: ["Anexo", "Térreo"],
      incerto: antigo,
      // Na dúvida fica onde o equipamento está hoje, nunca na Sede.
      predio: antigo ? galpao.predio : e.anexo.predio,
    });
  });
});

describe("o que mais volta ao fim do mês", () => {
  it("dois candidatos e o nome da unidade de depois: fica, marcado", async () => {
    const e = await prepararSede();
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const outro = await novoPredio(e.ator, filial, "Outro");
    await sql1(
      e.ator,
      sql`update edificacao set criado_em = ${`${mesPassado()}-02`}`,
    );
    const { versao } = await predioDe(e.ator, e.predio);
    await moverEdificacao(
      e.ator,
      e.predio,
      { unidadeId: filial, versao, confirmacao: "Sede" },
      ip,
    );
    await mover(e.ator, e.ids[0], e.anexo.terreo);
    await semIds(e.ator);
    await renomear(e.ator, e.predio, "Sede X");
    await renomear(e.ator, outro.predio, "Sede");
    await virarOMes(e.ator.organizacaoId);
    expect((await listaGuardada(e.ator))[0]).toMatchObject({
      codigo: "EXT-001",
      incerto: true,
      predio: e.anexo.predio,
    });
    const [ronda1] = await sql1(
      e.ator,
      sql`select id from ronda where fechada_em is not null`,
    );
    const tela = await consulta.telaDaRonda(e.ator, String(ronda1.id));
    expect(tela && "fechada" in tela && tela.fechada[0]).toMatchObject({
      codigo: "EXT-001",
      lugarIncerto: true,
    });
    const [{ total }] = await sql1(
      e.ator,
      sql`select count(*)::int as total from equipamento_evento
           where acao = 'nao_inspecionado' and dados ? 'lugarIncerto'`,
    );
    expect(total).toBe(1);
  });

  it("endereço que não casa com nada fica, marcado, e a ronda fecha incompleta", async () => {
    const e = await prepararSede();
    await mover(e.ator, e.ids[0], e.anexo.terreo);
    await semIds(e.ator);
    await comoDono(`update equipamento_evento
        set dados = jsonb_set(dados, '{de,edificacao}', '"Nunca existiu"')
      where organizacao_id = '${e.ator.organizacaoId}' and acao = 'movido'`);
    await virarOMes(e.ator.organizacaoId);
    expect((await listaGuardada(e.ator))[0]).toMatchObject({
      codigo: "EXT-001",
      resultado: "pendente",
      incerto: true,
    });
  });

  it("código, atributos e nome do pavimento são os daquele mês", async () => {
    const e = await prepararSede();
    await editarEquipamento(
      e.ator,
      e.ids[0],
      {
        versao: 1,
        codigo: "TROCADO-9",
        atributos: { agente: "co2", carga: "4" },
      },
      ip,
    );
    const { locais } = await predioDe(e.ator, e.predio);
    await editarLocal(
      e.ator,
      e.terreo,
      { nome: "Outro", tipo: "pavimento", versao: locais[0].versao },
      ip,
    );
    await virarOMes(e.ator.organizacaoId);
    expect((await listaGuardada(e.ator))[0]).toMatchObject({
      codigo: "EXT-001",
      descricao: "Pó ABC, 6 kg",
      caminho: ["Sede", "Térreo"],
    });
  });

  it("fechar, criar, pular e encerrar ficam na auditoria, uma vez", async () => {
    const e = await empresa();
    await planejamento.criarProgramacoes(
      e.ator,
      {
        tipos: ["extintor"],
        unidadeId: e.unidadeId,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const linhas = () =>
      sql1(
        e.ator,
        sql`select acao, ator_usuario_id as ator,
                   (dados->>'faltaram')::int as faltaram,
                   (dados->>'mesPulado')::boolean as pulado
              from auditoria
             where acao like 'ronda.%' or acao = 'programacao.encerrada'
             order by criado_em, acao, dados->>'mes'`,
      );
    await virarOMes(e.ator.organizacaoId, mesQueVem(2));
    const depois = await linhas();
    expect(depois.every((l) => l.ator === null)).toBe(true);
    expect(depois.filter((l) => l.acao === "ronda.criada")).toHaveLength(3);
    expect(
      depois
        .filter((l) => l.acao === "ronda.fechada")
        .map((l) => [l.faltaram, l.pulado]),
    ).toEqual([
      [2, false],
      [2, true],
    ]);
    await virarOMes(e.ator.organizacaoId, mesQueVem(2));
    expect(await linhas()).toHaveLength(depois.length);
  });
});

describe("mês pulado que ninguém pediu para fechar", () => {
  const planejar = (
    e: { ator: Ator; unidadeId: string },
    repeticao: number,
    comecaEm: number,
  ) =>
    planejamento.criarProgramacoes(
      e.ator,
      {
        tipos: ["extintor"],
        unidadeId: e.unidadeId,
        edificacaoIds: null,
        repeticao,
        dia: null,
        comecaEm,
      },
      ip,
    );
  const rondas = (ator: Ator) =>
    sql1(
      ator,
      sql`select mes, fechada_em is not null as fechada from ronda order by mes`,
    );
  const atrasadas = (ator: Ator) =>
    comContexto(ator, (tx) => atrasado(tx, hojeDasRondas()));

  it.each([
    ["só uma vez", 0],
    ["a cada dois meses", 2],
  ])("a tela enxerga: %s", async (_nome, repeticao) => {
    const e = await empresa();
    await planejar(e, repeticao, 1);
    await voltarUmMes(e.ator);
    expect(await atrasadas(e.ator)).toBe(true);
    await consulta.listarRondas(e.ator);
    expect(await rondas(e.ator)).toEqual([
      { mes: mesPassado(), fechada: true },
    ]);
    expect(await atrasadas(e.ator)).toBe(false);
    const [auditado] = await sql1(
      e.ator,
      sql`select count(*)::int as total from auditoria
           where acao = 'programacao.encerrada'`,
    );
    expect(auditado.total).toBe(repeticao === 0 ? 1 : 0);
  });

  it("parar preenche todos os meses antes de parar", async () => {
    const e = await empresa();
    const { ids } = await planejar(e, 1, 1);
    await voltarUmMes(e.ator, 3);
    await planejamento.pararProgramacao(e.ator, { id: ids[0] }, ip);
    expect((await rondas(e.ator)).map((r) => r.mes)).toEqual(
      [3, 2, 1, 0].map(mesPassado),
    );
  });
});

describe("as outras rondas e as fotos", () => {
  it("'nas outras' só grava onde a outra ronda tem o que inspecionar", async () => {
    const e = await empresa();
    const [andar] = (
      await criarLocais(
        e.ator,
        {
          edificacaoId: e.predio,
          paiId: null,
          tipo: "pavimento",
          nomes: ["1º andar"],
        },
        ip,
      )
    ).ids;
    await cadastrar(e.ator, andar, "EXT-003");
    await adicionarEquipamentos(
      e.ator,
      {
        chave: randomUUID(),
        tipo: "sinalizacao",
        quantidade: 1,
        codigo: "SIN-001",
        localId: e.terreo,
        atributos: { categoria: Object.keys(CATEGORIAS_DE_PLACA)[0] },
      },
      ip,
    );
    await programar(e);
    await planejamento.criarProgramacoes(
      e.ator,
      {
        tipos: ["sinalizacao"],
        unidadeId: e.unidadeId,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const { rondas } = await consulta.listarRondas(e.ator);
    const extintores = rondas.find((r) => r.tipo === "extintor");
    const feito = await distribuicao.distribuir(
      e.ator,
      {
        rondaId: extintores?.id,
        pavimentos: [{ pavimentoId: andar, membroIds: [e.ator.membroId] }],
        nasOutras: true,
      },
      ip,
    );
    expect(feito.rondas).toBe(1);
    const depois = await consulta.listarRondas(e.ator);
    expect(depois.rondas.map((r) => [r.tipo, r.seus])).toEqual([
      ["extintor", ["1º andar"]],
      ["sinalizacao", []],
    ]);
  });

  it("foto vencida não conta no teto, e o descarte vai até o fim", async () => {
    const e = await empresa();
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into foto
          (id, organizacao_id, equipamento_id, edificacao_id, enviada_por,
           mime, bytes, criado_em)
        select gen_random_uuid(), ${e.ator.organizacaoId}, ${e.ids[0]},
               ${e.predio}, ${e.ator.usuarioId}, 'image/jpeg', 1,
               now() - interval '8 days'
          from generate_series(1, 1005)`),
    );
    await tirarFoto(e.ator, e.ids[0]);
    expect(await descartarSoltas(e.ator.organizacaoId)).toBe(1005);
  });
});

describe("o que cada um lê no histórico e na ronda", () => {
  it("sem rondas.ver ou nao_conformidades.ver, só que aconteceu", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    await semAcesso(e.ator, rondaId, e.ids[0]);
    const p = await pedido(e.ator, rondaId, e.ids[0], ["ext-lacre"]);
    await salvarInspecao(e.ator, p, ip);
    const [nc] = await ncsDe(e.ator);
    await ncs.concluir(
      e.ator,
      { id: nc.id, versao: nc.versao, conclusao: "engano", texto: "Estava lá" },
      ip,
    );
    const ler = async (permissoes: string[], pagina = 0) => {
      const quem = await pessoa(e.ator, permissoes, e.unidadeId, e.predio);
      const h = await historicoDoEquipamento(quem, e.ids[0], { pagina });
      return new Map(h?.eventos.map((v) => [v.acao, v.dados]));
    };
    const oculto = { oculto: true };
    const daRonda = ["inspecionado", "sem_acesso"];
    const daNc = ["nc_aberta", "nc_concluida"];

    const nada = await ler(["equipamentos.ver"]);
    for (const acao of [...daRonda, ...daNc]) {
      expect(nada.get(acao)).toEqual(oculto);
    }
    const soRondas = await ler(["equipamentos.ver", "rondas.ver"]);
    for (const acao of daRonda) expect(soRondas.get(acao)).not.toEqual(oculto);
    for (const acao of daNc) expect(soRondas.get(acao)).toEqual(oculto);
    const soNc = await ler(["equipamentos.ver", "nao_conformidades.ver"]);
    for (const acao of daRonda) expect(soNc.get(acao)).toEqual(oculto);
    for (const acao of daNc) expect(soNc.get(acao)).toHaveProperty("numero");
  });

  it("'os meus' sem pavimento devolve todos e avisa", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const tela = async () => {
      const t = await consulta.telaDaRonda(e.ator, rondaId, { meus: true });
      if (!t || !("itens" in t)) throw new Error("sem tela");
      return { meusVazio: t.meusVazio, itens: t.itens.length };
    };
    expect(await tela()).toEqual({ meusVazio: true, itens: 2 });
    await distribuicao.pegarPavimento(
      e.ator,
      { rondaId, pavimentoId: e.terreo },
      ip,
    );
    expect(await tela()).toEqual({ meusVazio: false, itens: 2 });
  });
});

describe("justificativa aceita na tela de inspecionar", () => {
  it("só a aceita, só nesta ronda e neste equipamento", async () => {
    const e = await empresa();
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    const aceita = async (equipamentoId: string) =>
      (await consulta.telaDeInspecao(e.ator, rondaId, equipamentoId))
        ?.justificativaAceita;
    const id = await semAcesso(e.ator, rondaId, e.ids[0]);
    expect(await aceita(e.ids[0])).toBe(false);
    await justificativas.responderJustificativa(
      e.ator,
      { id, aceitar: true },
      ip,
    );
    expect(await aceita(e.ids[0])).toBe(true);
    expect(await aceita(e.ids[1])).toBe(false);
  });
});

describe("fazer igual nas outras com a tela velha", () => {
  it("copiar lê o que está definido agora e não regrava esta ronda", async () => {
    const e = await empresa();
    await adicionarEquipamentos(
      e.ator,
      {
        chave: randomUUID(),
        tipo: "sinalizacao",
        quantidade: 1,
        codigo: "SIN-001",
        localId: e.terreo,
        atributos: { categoria: Object.keys(CATEGORIAS_DE_PLACA)[0] },
      },
      ip,
    );
    await planejamento.criarProgramacoes(
      e.ator,
      {
        tipos: ["extintor", "sinalizacao"],
        unidadeId: e.unidadeId,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const { rondas } = await consulta.listarRondas(e.ator);
    const [esta, outra] = ["extintor", "sinalizacao"].map(
      (tipo) => rondas.find((r) => r.tipo === tipo)?.id ?? "",
    );
    const faz = ["rondas.ver", "rondas.inspecionar"];
    const um = await pessoa(e.ator, faz, e.unidadeId, e.predio);
    const dois = await pessoa(e.ator, faz, e.unidadeId, e.predio);
    const definir = (membroId: string) =>
      distribuicao.distribuir(
        e.ator,
        {
          rondaId: esta,
          pavimentos: [{ pavimentoId: e.terreo, membroIds: [membroId] }],
        },
        ip,
      );
    const copiar = () =>
      distribuicao.distribuir(
        e.ator,
        { rondaId: esta, pavimentos: [], copiar: [e.terreo] },
        ip,
      );
    const donos = async (rondaId: string) =>
      (
        await sql1(
          e.ator,
          sql`select membro_ids as membros from ronda_pavimento
               where ronda_id = ${rondaId}`,
        )
      )[0]?.membros;

    // Sem definição, a cópia não apaga quem pegou na outra.
    await distribuicao.pegarPavimento(
      dois,
      { rondaId: outra, pavimentoId: e.terreo },
      ip,
    );
    await copiar();
    expect(await donos(outra)).toEqual([dois.membroId]);
    expect(await donos(esta)).toBeUndefined();

    await definir(um.membroId);
    await copiar();
    expect(await donos(outra)).toEqual([um.membroId]);

    // Os dois pedidos juntos: esta fica com o novo, em qualquer ordem.
    await Promise.all([definir(dois.membroId), copiar()]);
    expect(await donos(esta)).toEqual([dois.membroId]);
  });
});

describe("mudar com o lugar arquivado", () => {
  const programacaoDe = async (ator: Ator, id: string) =>
    (await consulta.programacoes(ator)).find((p) => p.id === id);
  const mudar = (
    ator: Ator,
    id: string,
    versao: number,
    edificacaoIds: string[] | null,
  ) =>
    planejamento.mudarProgramacao(
      ator,
      { id, versao, edificacaoIds, repeticao: 2, dia: null },
      ip,
    );
  const INDISPONIVEL = /não está mais disponível/;

  it("na unidade arquivada recusa sem campo, e volta a aceitar reativada", async () => {
    const e = await empresa();
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const { ids } = await programar({ ator: e.ator, unidadeId: filial });
    await arquivarUnidade(e.ator, filial, true, ip);

    await expect(mudar(e.ator, ids[0], 1, null)).rejects.toMatchObject({
      message: "Esta unidade está arquivada. Reative antes.",
      campo: undefined,
    });
    expect(await programacaoDe(e.ator, ids[0])).toMatchObject({
      repeticao: 1,
      versao: 1,
    });
    // "Planejar" continua com a recusa no campo que ele desenha.
    await expect(
      (async () => programar({ ator: e.ator, unidadeId: filial }))(),
    ).rejects.toMatchObject({
      message: "Escolha a unidade.",
      campo: "unidadeId",
    });

    await arquivarUnidade(e.ator, filial, false, ip);
    await mudar(e.ator, ids[0], 1, null);
    expect(await programacaoDe(e.ator, ids[0])).toMatchObject({
      repeticao: 2,
      versao: 2,
    });
  });

  it("guarda a edificação arquivada que já estava, e recusa a nova", async () => {
    const e = await empresa();
    const anexo = (await novoPredio(e.ator, e.unidadeId, "Anexo")).predio;
    const galpao = (await novoPredio(e.ator, e.unidadeId, "Galpão")).predio;
    const planejar = (tipo: string, edificacaoIds: string[]) =>
      planejamento.criarProgramacoes(
        e.ator,
        {
          tipos: [tipo],
          unidadeId: e.unidadeId,
          edificacaoIds,
          repeticao: 1,
          dia: null,
        },
        ip,
      );
    const { ids } = await planejar("extintor", [e.predio, anexo]);
    await arquivarEdificacao(e.ator, anexo, true, ip);
    await arquivarEdificacao(e.ator, galpao, true, ip);

    // Só com a arquivada, a programação não geraria ronda nenhuma.
    await expect(mudar(e.ator, ids[0], 1, [anexo])).rejects.toMatchObject({
      message: "Escolha pelo menos uma edificação.",
      campo: "edificacaoIds",
    });
    expect(await programacaoDe(e.ator, ids[0])).toMatchObject({ versao: 1 });

    // Com uma ativa junto, grava e guarda a arquivada.
    await mudar(e.ator, ids[0], 1, [e.predio, anexo]);
    expect(
      (await programacaoDe(e.ator, ids[0]))?.edificacaoIds?.toSorted(),
    ).toEqual([e.predio, anexo].toSorted());

    await expect(
      mudar(e.ator, ids[0], 2, [e.predio, anexo, galpao]),
    ).rejects.toThrow(INDISPONIVEL);
    // Ao planejar, arquivada nenhuma entra.
    await expect(planejar("hidrante", [e.predio, anexo])).rejects.toThrow(
      INDISPONIVEL,
    );

    // Tirada da lista, passa a ser nova como qualquer outra.
    await mudar(e.ator, ids[0], 2, [e.predio]);
    await expect(mudar(e.ator, ids[0], 3, [e.predio, anexo])).rejects.toThrow(
      INDISPONIVEL,
    );
  });

  it("'todas as edificações' grava mesmo com todas arquivadas", async () => {
    const e = await empresa();
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const { predio } = await novoPredio(e.ator, filial, "Anexo");
    const { ids } = await programar({ ator: e.ator, unidadeId: filial });
    await arquivarEdificacao(e.ator, predio, true, ip);

    await mudar(e.ator, ids[0], 1, null);
    expect(await programacaoDe(e.ator, ids[0])).toMatchObject({
      edificacaoIds: null,
      versao: 2,
    });
  });
});

describe("mudar com o prédio movido para outra unidade", () => {
  it("aceita o que já estava, mesmo arquivado depois na outra unidade", async () => {
    const e = await empresa();
    const deposito = await novoPredio(e.ator, e.unidadeId, "Depósito");
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const { ids } = await planejamento.criarProgramacoes(
      e.ator,
      {
        tipos: ["extintor"],
        unidadeId: e.unidadeId,
        edificacaoIds: [e.predio, deposito.predio],
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const { versao } = await predioDe(e.ator, deposito.predio);
    await moverEdificacao(
      e.ator,
      deposito.predio,
      { unidadeId: filial, versao, confirmacao: "Depósito" },
      ip,
    );
    await arquivarEdificacao(e.ator, deposito.predio, true, ip);

    await planejamento.mudarProgramacao(
      e.ator,
      {
        id: ids[0],
        versao: 1,
        edificacaoIds: [e.predio, deposito.predio],
        repeticao: 2,
        dia: null,
      },
      ip,
    );
    expect((await consulta.programacoes(e.ator))[0]).toMatchObject({
      versao: 2,
    });
  });

  it("guarda o que já estava, sem trazer equipamento nem nome de fora", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.unidadeId, "Anexo");
    await cadastrar(e.ator, anexo.terreo, "ANX-001");
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const galpao = await novoPredio(e.ator, filial, "Galpão");
    const planejar = (tipo: string, edificacaoIds: string[]) =>
      planejamento.criarProgramacoes(
        e.ator,
        {
          tipos: [tipo],
          unidadeId: e.unidadeId,
          edificacaoIds,
          repeticao: 1,
          dia: null,
        },
        ip,
      );
    const { ids } = await planejar("extintor", [e.predio, anexo.predio]);
    const moverSede = async (unidadeId: string) => {
      const { versao } = await predioDe(e.ator, e.predio);
      await moverEdificacao(
        e.ator,
        e.predio,
        { unidadeId, versao, confirmacao: "Sede" },
        ip,
      );
    };
    const mudar = (versao: number, edificacaoIds: string[]) =>
      planejamento.mudarProgramacao(
        e.ator,
        { id: ids[0], versao, edificacaoIds, repeticao: 1, dia: null },
        ip,
      );
    const guardadas = async (ator: Ator) =>
      (await consulta.programacoes(ator))
        .find((p) => p.id === ids[0])
        ?.edificacaoIds?.toSorted();
    const total = async () => (await rondaDe(e.ator)).total;
    await moverSede(filial);

    // Só com o que saiu, não há o que inspecionar aqui.
    await expect(mudar(1, [e.predio])).rejects.toMatchObject({
      message: "Escolha pelo menos uma edificação.",
      campo: "edificacaoIds",
    });
    await mudar(1, [e.predio, anexo.predio]);
    expect(await guardadas(e.ator)).toEqual(
      [e.predio, anexo.predio].toSorted(),
    );
    // De outra unidade e fora da lista: recusado como antes.
    await expect(
      mudar(2, [e.predio, anexo.predio, galpao.predio]),
    ).rejects.toThrow(/não está mais disponível/);
    await expect(
      planejar("hidrante", [e.predio, anexo.predio]),
    ).rejects.toThrow(/não está mais disponível/);

    // A ronda não pega o que está no prédio que saiu; voltando, pega de novo.
    expect(await total()).toBe(1);
    await moverSede(e.unidadeId);
    expect(await total()).toBe(3);
    await moverSede(filial);
    expect(await total()).toBe(1);

    // Nem no fechamento, nem na ronda do mês seguinte.
    await virarOMes(e.ator.organizacaoId, mesQueVem());
    expect((await listaGuardada(e.ator)).map((l) => l.codigo)).toEqual([
      "ANX-001",
    ]);
    const { rondas } = await consulta.listarRondas(e.ator, {
      mes: somarAoMes(mesDe(hojeDasRondas()), 1),
    });
    expect(rondas).toMatchObject([{ total: 1 }]);

    // Quem só alcança a Matriz recebe o id, e nenhum nome para ele.
    const daMatriz = await pessoa(
      e.ator,
      ["rondas.ver", "rondas.planejar"],
      e.unidadeId,
    );
    expect(await guardadas(daMatriz)).toContain(e.predio);
    const estrutura = await estruturaDaEmpresa(daMatriz);
    expect(JSON.stringify(estrutura)).not.toContain(e.predio);
    expect(
      JSON.stringify([estrutura, await consulta.programacoes(daMatriz)]),
    ).not.toContain("Sede");
  });
});
