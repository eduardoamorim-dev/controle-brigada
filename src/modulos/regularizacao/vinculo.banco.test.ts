import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { auditoria } from "@/modulos/auditoria/schema";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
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
import { listarDocumentos, listarProcessos } from "./consulta";
import * as docs from "./operacoes";
import * as processos from "./processos";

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
    nomeDaEmpresa: "Vínculo",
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
  // A falta de AVCB tem os testes dela: aqui só interessa o vínculo.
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

const recusa = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "ok";
  } catch (erro) {
    return (erro as Error).message;
  }
};

const registros = (ator: Ator, id: string) =>
  comContexto(ator, (tx) =>
    tx
      .select({ acao: auditoria.acao, dados: auditoria.dados })
      .from(auditoria)
      .where(eq(auditoria.alvoId, id))
      .orderBy(auditoria.criadoEm, auditoria.id),
  );

/** O pedido de registro do documento que saiu do processo. */
const pedido = (
  edificacaoId: string,
  processoId: string,
  mais: Partial<docs.NovoDocumento> = {},
) => ({
  chave: randomUUID(),
  edificacaoId,
  tipo: "avcb",
  emitidoEm: hoje,
  venceEm: somarDias(hoje, 400),
  processoId,
  ...mais,
});

const concluir = (
  a: Awaited<ReturnType<typeof empresa>>,
  versao = 1,
  situacao = "concluido",
) =>
  processos.atualizarProcesso(a.ator, a.processoId, { versao, situacao }, ip);

const doProcesso = async (ator: Ator) =>
  (await listarProcessos(ator, { situacao: "todos" })).itens[0];

describe("o documento que sai do processo", () => {
  it("só de processo concluído; os dois passam a mostrar o vínculo", async () => {
    const a = await empresa();
    expect(await doProcesso(a.ator)).toMatchObject({
      documento: null,
      podeRegistrarDocumento: false,
    });
    expect(
      await recusa(() =>
        docs.registrarDocumento(a.ator, pedido(a.sede, a.processoId), ip),
      ),
    ).toMatch(/processo concluído/);
    await concluir(a);
    expect((await doProcesso(a.ator)).podeRegistrarDocumento).toBe(true);
    const envio = pedido(a.sede, a.processoId, { numero: "12" });
    const { id } = await docs.registrarDocumento(a.ator, envio, ip);
    expect(await docs.registrarDocumento(a.ator, envio, ip)).toEqual({ id });
    // O processo faz parte do pedido: sem ele, já não é o mesmo envio.
    expect(
      await recusa(() =>
        docs.registrarDocumento(
          a.ator,
          { ...envio, processoId: undefined },
          ip,
        ),
      ),
    ).not.toBe("ok");
    expect(await doProcesso(a.ator)).toMatchObject({
      documento: { id, nome: "AVCB nº 12" },
      podeRegistrarDocumento: false,
    });
    const { itens } = await listarDocumentos(a.ator);
    expect(itens[0].processo).toEqual({ id: a.processoId, protocolo: null });
    expect((await registros(a.ator, id))[0].dados).toMatchObject({
      processoId: a.processoId,
    });
    // Reabrir o processo não solta o documento.
    await concluir(a, 2, "em_analise");
    expect((await doProcesso(a.ator)).documento?.id).toBe(id);
  });

  it("mesmo prédio, mesmo tipo, processo não arquivado", async () => {
    const a = await empresa();
    const outra = await empresa();
    await concluir(a);
    await concluir(outra);
    const registrar = (dados: docs.NovoDocumento) =>
      recusa(() => docs.registrarDocumento(a.ator, dados, ip));
    for (const dados of [
      pedido(a.anexo, a.processoId),
      pedido(a.sede, outra.processoId),
      pedido(a.sede, randomUUID()),
      pedido(a.sede, "torto"),
    ]) {
      expect(await registrar(dados)).toBe(processos.SEM_ESTE_PROCESSO);
    }
    expect(
      await registrar(pedido(a.sede, a.processoId, { tipo: "clcb" })),
    ).toMatch(/mesmo tipo/);
    await processos.arquivarProcesso(a.ator, a.processoId, { versao: 2 }, ip);
    expect(await registrar(pedido(a.sede, a.processoId))).toBe(
      "Este processo está arquivado.",
    );
    expect((await doProcesso(a.ator)).podeRegistrarDocumento).toBe(false);
    expect((await listarDocumentos(a.ator)).total).toBe(0);
  });

  it("um por vez: arquivado o errado, registra outro, e o errado não volta", async () => {
    const a = await empresa();
    await concluir(a);
    const um = await docs.registrarDocumento(
      a.ator,
      pedido(a.sede, a.processoId),
      ip,
    );
    const atual = { substituiId: um.id, substituiVersao: 1 };
    expect(
      await recusa(() =>
        docs.registrarDocumento(
          a.ator,
          pedido(a.sede, a.processoId, atual),
          ip,
        ),
      ),
    ).toMatch(/já tem o documento/);
    await docs.arquivarDocumento(a.ator, um.id, { versao: 1 }, ip);
    expect((await doProcesso(a.ator)).documento).toBeNull();
    const dois = await docs.registrarDocumento(
      a.ator,
      pedido(a.sede, a.processoId),
      ip,
    );
    expect((await doProcesso(a.ator)).documento?.id).toBe(dois.id);
    expect(
      await recusa(() =>
        docs.reativarDocumento(a.ator, um.id, { versao: 2 }, ip),
      ),
    ).not.toBe("ok");
    // Sem a frase do tipo na frente: num tipo que convive, barra o processo.
    await comContexto(a.ator, (tx) =>
      tx.execute(
        sql`update documento_de_regularizacao set substituido_por = ${dois.id} where id = ${um.id}`,
      ),
    );
    expect(
      await recusa(() =>
        docs.reativarDocumento(a.ator, um.id, { versao: 2 }, ip),
      ),
    ).toMatch(/já tem outro/);
  });

  it("a renovação sai do processo novo; o banco recusa dois no mesmo", async () => {
    const a = await empresa();
    await concluir(a);
    const antigo = await docs.registrarDocumento(
      a.ator,
      pedido(a.sede, a.processoId),
      ip,
    );
    const novo = await processos.abrirProcesso(
      a.ator,
      { chave: randomUUID(), edificacaoId: a.sede, tipo: "avcb" },
      ip,
    );
    await processos.atualizarProcesso(
      a.ator,
      novo.id,
      { versao: 1, situacao: "concluido" },
      ip,
    );
    await docs.registrarDocumento(
      a.ator,
      pedido(a.sede, novo.id, {
        substituiId: antigo.id,
        substituiVersao: 1,
      }),
      ip,
    );
    const { itens } = await listarDocumentos(a.ator, { situacao: "todos" });
    expect(itens.map((d) => d.processo?.id).sort()).toEqual(
      [a.processoId, novo.id].sort(),
    );
    await expect(
      comContexto(a.ator, (tx) =>
        tx.execute(
          sql`update documento_de_regularizacao set processo_id = ${novo.id}`,
        ),
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("quem só vê não registra; prédio fora de uso não oferece", async () => {
    const a = await empresa();
    await concluir(a);
    const soVe = await pessoa(a, [["regularizacao.ver"]]);
    expect((await doProcesso(soVe)).podeRegistrarDocumento).toBe(false);
    await expect(
      docs.registrarDocumento(soVe, pedido(a.sede, a.processoId), ip),
    ).rejects.toMatchObject({ name: "AcessoNegado" });
    await arquivarEdificacao(a.ator, a.sede, true, ip);
    expect((await doProcesso(a.ator)).podeRegistrarDocumento).toBe(false);
  });
});
