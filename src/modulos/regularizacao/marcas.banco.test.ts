import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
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
import { listarProcessos } from "./consulta";
import * as exigencias from "./exigencias";
import * as processos from "./processos";
import * as vistorias from "./vistorias";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto.ator;
}

async function conta() {
  const c = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(c.id);
  return c.id;
}

/** Matriz com Sede e Anexo, dispensados de AVCB, e um processo na Sede. */
async function empresa() {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Marcas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(usuarioId);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId: matriz.id, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  const sede = await predio("Sede");
  const anexo = await predio("Anexo");
  // A falta de AVCB tem os testes dela: aqui só interessam as marcas.
  await comContexto(ator, (tx) =>
    tx.update(edificacao).set({ avcbDispensadoEm: new Date() }),
  );
  const { id: processoId } = await processos.abrirProcesso(
    ator,
    { chave: randomUUID(), edificacaoId: sede, tipo: "avcb" },
    ip,
  );
  return { ator, unidadeId: matriz.id, sede, anexo, processoId };
}

async function pessoa(
  e: Awaited<ReturnType<typeof empresa>>,
  ...cargos: [permissoes: string[], edificacaoId?: string][]
): Promise<Ator> {
  const usuarioId = await conta();
  const { organizacaoId } = e.ator;
  const [m] = await comContexto(e.ator, (tx) =>
    tx
      .insert(membro)
      .values({ organizacaoId, usuarioId, nome: "Pessoa" })
      .returning(),
  );
  for (const [permissoes, edificacaoId] of cargos) {
    const { id: cargoId } = await criarCargo(
      e.ator,
      {
        nome: `Cargo ${randomUUID().slice(0, 8)}`,
        descricao: "",
        permissoes,
      },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: edificacaoId ? e.unidadeId : null,
        edificacaoId: edificacaoId ?? null,
      }),
    );
  }
  return atorDe(usuarioId);
}

const _recusa = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "ok";
  } catch (erro) {
    return (erro as Error).message;
  }
};

const marcas = async (ator: Ator) =>
  (await listarProcessos(ator, { situacao: "todos" })).itens
    .map((p) => [p.edificacao, p.comExigencia, p.aguardandoVistoria])
    .sort();

const exigir = (ator: Ator, processoId: string) =>
  exigencias.registrarExigencia(
    ator,
    { chave: randomUUID(), processoId, texto: "Trocar a porta" },
    ip,
  );

const marcar = (ator: Ator, processoId: string) =>
  vistorias.marcarVistoria(
    ator,
    { chave: randomUUID(), processoId, data: hoje, tipo: "bombeiros" },
    ip,
  );

/** Quantas consultas ao banco a função faz. */
async function consultas(f: () => Promise<unknown>) {
  const original = db.$client.connect.bind(db.$client);
  let n = 0;
  const espiao = vi
    .spyOn(db.$client, "connect")
    .mockImplementation((async () => {
      const cliente = await original();
      const query = cliente.query.bind(cliente);
      cliente.query = ((...args: Parameters<typeof query>) => {
        n += 1;
        return query(...args);
      }) as typeof cliente.query;
      const soltar = cliente.release.bind(cliente);
      cliente.release = (erro) => {
        cliente.query = query;
        cliente.release = soltar;
        soltar(erro);
      };
      return cliente;
    }) as never);
  try {
    await f();
  } finally {
    espiao.mockRestore();
  }
  return n;
}

describe("as marcas na lista de processos", () => {
  it("acendem com o que está por fazer e apagam quando se resolve", async () => {
    const a = await empresa();
    await processos.abrirProcesso(
      a.ator,
      { chave: randomUUID(), edificacaoId: a.anexo, tipo: "avcb" },
      ip,
    );
    const nada = [
      ["Anexo", false, false],
      ["Sede", false, false],
    ];
    expect(await marcas(a.ator)).toEqual(nada);

    const x = await exigir(a.ator, a.processoId);
    const v = await marcar(a.ator, a.processoId);
    // Só o processo que tem acende.
    expect(await marcas(a.ator)).toEqual([nada[0], ["Sede", true, true]]);

    await exigencias.cumprirExigencia(
      a.ator,
      x.id,
      { versao: 1, cumprida: true },
      ip,
    );
    await vistorias.editarVistoria(
      a.ator,
      v.id,
      { versao: 1, data: hoje, tipo: "bombeiros", resultado: "aprovada" },
      ip,
    );
    expect(await marcas(a.ator)).toEqual(nada);

    const y = await exigir(a.ator, a.processoId);
    const w = await marcar(a.ator, a.processoId);
    await exigencias.arquivarExigencia(a.ator, y.id, { versao: 1 }, ip);
    await vistorias.arquivarVistoria(a.ator, w.id, { versao: 1 }, ip);
    expect(await marcas(a.ator)).toEqual(nada);
  });

  it("processo fechado ou arquivado não acende", async () => {
    const a = await empresa();
    await exigir(a.ator, a.processoId);
    await marcar(a.ator, a.processoId);
    const apagado = [["Sede", false, false]];
    await processos.atualizarProcesso(
      a.ator,
      a.processoId,
      { versao: 1, situacao: "concluido" },
      ip,
    );
    expect(await marcas(a.ator)).toEqual(apagado);
    await processos.atualizarProcesso(
      a.ator,
      a.processoId,
      { versao: 2, situacao: "em_analise" },
      ip,
    );
    expect(await marcas(a.ator)).toEqual([["Sede", true, true]]);
    await processos.arquivarProcesso(a.ator, a.processoId, { versao: 3 }, ip);
    expect(await marcas(a.ator)).toEqual(apagado);
  });

  it("só o prédio que a pessoa vê; e o número de consultas não cresce com a lista", async () => {
    const a = await empresa();
    const outra = await empresa();
    await exigir(a.ator, a.processoId);
    const doAnexo = await pessoa(a, [["regularizacao.ver"], a.anexo]);
    expect(await marcas(doAnexo)).toEqual([]);
    // A marca de uma empresa não acende na outra.
    expect(await marcas(outra.ator)).toEqual([["Sede", false, false]]);

    const um = await consultas(() => listarProcessos(a.ator));
    expect(um).toBeGreaterThan(0);
    for (const tipo of ["clcb", "pscip"]) {
      for (const edificacaoId of [a.sede, a.anexo]) {
        const { id } = await processos.abrirProcesso(
          a.ator,
          { chave: randomUUID(), edificacaoId, tipo },
          ip,
        );
        await exigir(a.ator, id);
        await marcar(a.ator, id);
      }
    }
    expect((await listarProcessos(a.ator)).total).toBe(5);
    expect(await consultas(() => listarProcessos(a.ator))).toBe(um);
  });
});
