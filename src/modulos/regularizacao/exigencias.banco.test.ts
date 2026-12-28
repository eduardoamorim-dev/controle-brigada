import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { contarAlertas, listarAlertas } from "@/modulos/alertas/consulta";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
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
import { painel } from "@/modulos/painel/consulta";
import { MUDOU } from "./comum";
import * as op from "./exigencias";
import * as processos from "./processos";
import { EXIGENCIAS_POR_PROCESSO } from "./regras";
import { exigenciaDoProcesso as exigencia } from "./schema";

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
    nomeDaEmpresa: "Exigências",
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
  // A falta de AVCB tem os testes dela: aqui só interessam as exigências.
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

const nova = (processoId: string, mais: Partial<op.NovaExigencia> = {}) => ({
  chave: randomUUID(),
  processoId,
  texto: "Instalar luz de emergência",
  ...mais,
});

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

/** O que o resumo da aba Vencimentos conta, somado à mão: o número do sino. */
const resumo = async (ator: Ator) => {
  const { numeros: n } = await listarAlertas(ator);
  return Object.values(n).reduce((a, b) => a + b, 0);
};

/** As linhas na lista; de passagem, o sino conta o que o resumo dela conta. */
const nosAlertas = async (ator: Ator) => {
  const { itens } = await listarAlertas(ator);
  expect(await contarAlertas(ator)).toBe(await resumo(ator));
  return itens.flatMap((i) =>
    i.linha === "exigencia" ? [[i.texto, i.grupo]] : [],
  );
};

describe("exigências do processo", () => {
  it("registra, edita, cumpre, reabre e arquiva; o texto fica fora da auditoria", async () => {
    const a = await empresa();
    const { id } = await op.registrarExigencia(
      a.ator,
      nova(a.processoId, { prazo: somarDias(hoje, 3) }),
      ip,
    );
    expect(await op.listarExigencias(a.ator, a.processoId)).toEqual({
      gerir: true,
      itens: [
        {
          id,
          versao: 1,
          texto: "Instalar luz de emergência",
          prazo: somarDias(hoje, 3),
          cumpridaEm: null,
        },
      ],
    });
    const edicao = { versao: 1, texto: "Trocar a porta corta-fogo" };
    expect(await op.editarExigencia(a.ator, id, edicao, ip)).toEqual({
      mudou: true,
    });
    expect(await recusa(() => op.editarExigencia(a.ator, id, edicao, ip))).toBe(
      MUDOU,
    );
    expect(
      await op.editarExigencia(a.ator, id, { ...edicao, versao: 2 }, ip),
    ).toEqual({ mudou: false });
    await op.cumprirExigencia(a.ator, id, { versao: 2, cumprida: true }, ip);
    expect(
      await op.cumprirExigencia(a.ator, id, { versao: 3, cumprida: true }, ip),
    ).toEqual({ mudou: false });
    await op.cumprirExigencia(a.ator, id, { versao: 3, cumprida: false }, ip);
    await op.arquivarExigencia(a.ator, id, { versao: 4 }, ip);
    expect((await op.listarExigencias(a.ator, a.processoId)).itens).toEqual([]);
    const dados = {
      tipo: "avcb",
      edificacaoId: a.sede,
      processoId: a.processoId,
    };
    expect(await registros(a.ator, id)).toEqual(
      [
        "exigencia.registrada",
        "exigencia.editada",
        "exigencia.cumprida",
        "exigencia.reaberta",
        "exigencia.arquivada",
      ].map((acao) => ({ acao, dados })),
    );
    const { itens } = await listarAuditoria(a.ator, { area: "regularizacao" });
    expect(itens[0]).toMatchObject({
      acao: "exigencia.arquivada",
      campos: { alvo: "AVCB", onde: "Sede" },
    });
  });

  it("o mesmo envio não grava outra; campo ruim é recusado", async () => {
    const a = await empresa();
    const pedido = nova(a.processoId);
    const { id } = await op.registrarExigencia(a.ator, pedido, ip);
    expect(await op.registrarExigencia(a.ator, pedido, ip)).toEqual({ id });
    expect(
      await recusa(() =>
        op.registrarExigencia(a.ator, { ...pedido, texto: "Outra" }, ip),
      ),
    ).toBe(processos.JA_ENVIADO);
    for (const mais of [
      { texto: "  " },
      { texto: "x".repeat(501) },
      { texto: "a\u202Eb" },
      { prazo: "amanhã" },
    ]) {
      expect(
        await recusa(() =>
          op.registrarExigencia(a.ator, nova(a.processoId, mais), ip),
        ),
      ).not.toBe("ok");
    }
  });

  it("quem pode: ver para ler, cuidar do prédio para gravar; de fora, não existe", async () => {
    const a = await empresa();
    const outra = await empresa();
    // Com prazo hoje, para haver alerta que o corte possa esconder.
    const { id } = await op.registrarExigencia(
      a.ator,
      nova(a.processoId, { prazo: hoje }),
      ip,
    );
    const soVe = await pessoa(
      a,
      [["regularizacao.ver"]],
      [["regularizacao.gerir"], a.anexo],
    );
    expect((await op.listarExigencias(soVe, a.processoId)).gerir).toBe(false);
    for (const f of [
      () => op.registrarExigencia(soVe, nova(a.processoId), ip),
      () => op.editarExigencia(soVe, id, { versao: 1, texto: "x" }, ip),
      () => op.cumprirExigencia(soVe, id, { versao: 1, cumprida: true }, ip),
      () => op.arquivarExigencia(soVe, id, { versao: 1 }, ip),
    ]) {
      await expect(f()).rejects.toMatchObject({ name: "AcessoNegado" });
    }
    const doAnexo = await pessoa(a, [["regularizacao.gerir"], a.anexo]);
    for (const quem of [doAnexo, outra.ator]) {
      expect(await recusa(() => op.listarExigencias(quem, a.processoId))).toBe(
        processos.SEM_ESTE_PROCESSO,
      );
      expect(
        await recusa(() => op.registrarExigencia(quem, nova(a.processoId), ip)),
      ).toBe(processos.SEM_ESTE_PROCESSO);
      expect(
        await recusa(() => op.arquivarExigencia(quem, id, { versao: 1 }, ip)),
      ).toBe(op.SEM_ESTA_EXIGENCIA);
    }
    expect(await nosAlertas(a.ator)).toHaveLength(1);
    expect(await nosAlertas(doAnexo)).toEqual([]);
    await expect(
      comContexto(a.ator, (tx) =>
        tx.execute(sql`delete from exigencia_do_processo`),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("alerta pelo prazo, até 15 dias; some ao cumprir, arquivar ou encerrar", async () => {
    const a = await empresa();
    const criar = (texto: string, dias?: number) =>
      op.registrarExigencia(
        a.ator,
        nova(a.processoId, {
          texto,
          prazo: dias === undefined ? undefined : somarDias(hoje, dias),
        }),
        ip,
      );
    const atrasada = await criar("Atrasada", -1);
    await criar("Hoje", 0);
    const limite = await criar("No limite", 15);
    await criar("Longe", 16);
    await criar("Sem prazo");
    expect(await nosAlertas(a.ator)).toEqual([
      ["Atrasada", "passou"],
      ["Hoje", "proximos"],
      ["No limite", "proximos"],
    ]);
    let p = await painel(a.ator);
    expect(p.atencao?.documentos).toEqual({
      vencidos: 1,
      vencendo: 2,
      sem: 0,
    });
    expect(p.comece.nada).toBe(false);
    expect((await listarAlertas(a.ator, { tipo: "extintor" })).total).toBe(0);
    expect((await listarAlertas(a.ator, { busca: "no limite" })).total).toBe(1);

    await op.cumprirExigencia(
      a.ator,
      atrasada.id,
      { versao: 1, cumprida: true },
      ip,
    );
    await op.arquivarExigencia(a.ator, limite.id, { versao: 1 }, ip);
    expect(await nosAlertas(a.ator)).toEqual([["Hoje", "proximos"]]);
    await processos.atualizarProcesso(
      a.ator,
      a.processoId,
      { versao: 1, situacao: "concluido" },
      ip,
    );
    expect(await nosAlertas(a.ator)).toEqual([]);
    p = await painel(a.ator);
    expect(p.atencao?.documentos).toEqual({
      vencidos: 0,
      vencendo: 0,
      sem: 0,
    });
    // Processo fechado não recebe exigência nova.
    expect(await recusa(() => criar("Nova", 1))).toMatch(/não está em aberto/);
  });

  it("processo arquivado ou prédio fora de uso: nem alerta nem exigência nova", async () => {
    const a = await empresa();
    const { id } = await op.registrarExigencia(
      a.ator,
      nova(a.processoId, { prazo: hoje }),
      ip,
    );
    await arquivarEdificacao(a.ator, a.sede, true, ip);
    expect(await nosAlertas(a.ator)).toEqual([]);
    expect(
      await recusa(() => op.registrarExigencia(a.ator, nova(a.processoId), ip)),
    ).toBe("O prédio deste processo está arquivado.");
    // O que existe ainda se cumpre.
    await op.cumprirExigencia(a.ator, id, { versao: 1, cumprida: true }, ip);
    await arquivarEdificacao(a.ator, a.sede, false, ip);
    await op.cumprirExigencia(a.ator, id, { versao: 2, cumprida: false }, ip);
    expect(await nosAlertas(a.ator)).toHaveLength(1);
    await processos.arquivarProcesso(a.ator, a.processoId, { versao: 1 }, ip);
    expect(await nosAlertas(a.ator)).toEqual([]);
    // Arquivado, ainda "em elaboração": não recebe exigência nova.
    expect(
      await recusa(() => op.registrarExigencia(a.ator, nova(a.processoId), ip)),
    ).toBe("Este processo está arquivado.");
  });

  it("o teto por processo conta as arquivadas", async () => {
    const a = await empresa();
    await comContexto(a.ator, (tx) =>
      tx.insert(exigencia).values(
        Array.from({ length: EXIGENCIAS_POR_PROCESSO }, () => ({
          organizacaoId: a.ator.organizacaoId,
          processoId: a.processoId,
          texto: "x",
          chave: randomUUID(),
          envio: "x",
          arquivadoEm: new Date(),
        })),
      ),
    );
    expect(
      await recusa(() => op.registrarExigencia(a.ator, nova(a.processoId), ip)),
    ).toMatch(/chegou a 100 exigências/);
  });
});
