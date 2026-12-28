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
import * as processos from "./processos";
import { VISTORIAS_POR_PROCESSO } from "./regras";
import { vistoriaDoProcesso as vistoria } from "./schema";
import * as op from "./vistorias";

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
    nomeDaEmpresa: "Vistorias",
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
  // A falta de AVCB tem os testes dela: aqui só interessam as vistorias.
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

const nova = (processoId: string, mais: Partial<op.NovaVistoria> = {}) => ({
  chave: randomUUID(),
  processoId,
  data: hoje,
  tipo: "bombeiros",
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
    i.linha === "vistoria" ? [[i.data, i.grupo]] : [],
  );
};

describe("vistorias do processo", () => {
  it("marca, diz o resultado e arquiva; a observação fica fora da auditoria", async () => {
    const a = await empresa();
    const { id } = await op.marcarVistoria(a.ator, nova(a.processoId), ip);
    expect(await op.listarVistorias(a.ator, a.processoId)).toEqual({
      gerir: true,
      itens: [
        {
          id,
          versao: 1,
          data: hoje,
          tipo: "bombeiros",
          resultado: null,
          observacao: null,
        },
      ],
    });
    const edicao = {
      versao: 1,
      data: hoje,
      tipo: "bombeiros",
      resultado: "com_exigencia",
      observacao: "Falta a sinalização",
    };
    expect(await op.editarVistoria(a.ator, id, edicao, ip)).toEqual({
      mudou: true,
    });
    expect(await recusa(() => op.editarVistoria(a.ator, id, edicao, ip))).toBe(
      MUDOU,
    );
    expect(
      await op.editarVistoria(a.ator, id, { ...edicao, versao: 2 }, ip),
    ).toEqual({ mudou: false });
    await op.arquivarVistoria(a.ator, id, { versao: 2 }, ip);
    expect((await op.listarVistorias(a.ator, a.processoId)).itens).toEqual([]);
    const dados = {
      tipo: "avcb",
      edificacaoId: a.sede,
      processoId: a.processoId,
    };
    expect(await registros(a.ator, id)).toEqual(
      ["vistoria.marcada", "vistoria.editada", "vistoria.arquivada"].map(
        (acao) => ({ acao, dados }),
      ),
    );
    const { itens } = await listarAuditoria(a.ator, { area: "regularizacao" });
    expect(itens[0]).toMatchObject({
      acao: "vistoria.arquivada",
      campos: { alvo: "AVCB", onde: "Sede" },
    });
  });

  it("o mesmo envio não grava outra; campo ruim e resultado adiantado não passam", async () => {
    const a = await empresa();
    const pedido = nova(a.processoId);
    const { id } = await op.marcarVistoria(a.ator, pedido, ip);
    expect(await op.marcarVistoria(a.ator, pedido, ip)).toEqual({ id });
    expect(
      await recusa(() =>
        op.marcarVistoria(a.ator, { ...pedido, tipo: "retorno" }, ip),
      ),
    ).toBe(processos.JA_ENVIADO);
    for (const mais of [
      { data: "" },
      { data: "amanhã" },
      { tipo: "outra" },
      { resultado: "talvez" },
      { observacao: "x".repeat(501) },
      { data: somarDias(hoje, 1), resultado: "aprovada" },
    ]) {
      expect(
        await recusa(() =>
          op.marcarVistoria(a.ator, nova(a.processoId, mais), ip),
        ),
      ).not.toBe("ok");
    }
  });

  it("quem pode: ver para ler, cuidar do prédio para gravar; de fora, não existe", async () => {
    const a = await empresa();
    const outra = await empresa();
    const { id } = await op.marcarVistoria(a.ator, nova(a.processoId), ip);
    const soVe = await pessoa(
      a,
      [["regularizacao.ver"]],
      [["regularizacao.gerir"], a.anexo],
    );
    expect((await op.listarVistorias(soVe, a.processoId)).gerir).toBe(false);
    const edicao = { versao: 1, data: hoje, tipo: "interna" };
    for (const f of [
      () => op.marcarVistoria(soVe, nova(a.processoId), ip),
      () => op.editarVistoria(soVe, id, edicao, ip),
      () => op.arquivarVistoria(soVe, id, { versao: 1 }, ip),
    ]) {
      await expect(f()).rejects.toMatchObject({ name: "AcessoNegado" });
    }
    const doAnexo = await pessoa(a, [["regularizacao.gerir"], a.anexo]);
    for (const quem of [doAnexo, outra.ator]) {
      expect(await recusa(() => op.listarVistorias(quem, a.processoId))).toBe(
        processos.SEM_ESTE_PROCESSO,
      );
      expect(
        await recusa(() => op.marcarVistoria(quem, nova(a.processoId), ip)),
      ).toBe(processos.SEM_ESTE_PROCESSO);
      expect(
        await recusa(() => op.arquivarVistoria(quem, id, { versao: 1 }, ip)),
      ).toBe(op.SEM_ESTA_VISTORIA);
    }
    expect(await nosAlertas(a.ator)).toHaveLength(1);
    expect(await nosAlertas(doAnexo)).toEqual([]);
    await expect(
      comContexto(a.ator, (tx) =>
        tx.execute(sql`delete from vistoria_do_processo`),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("alerta: marcada em até 15 dias ou passada sem resultado", async () => {
    const a = await empresa();
    const marcar = (dias: number, mais = {}) =>
      op.marcarVistoria(
        a.ator,
        nova(a.processoId, { data: somarDias(hoje, dias), ...mais }),
        ip,
      );
    const passada = await marcar(-1);
    await marcar(-2, { resultado: "aprovada" });
    const limite = await marcar(15);
    await marcar(16);
    expect(await nosAlertas(a.ator)).toEqual([
      [somarDias(hoje, -1), "passou"],
      [somarDias(hoje, 15), "proximos"],
    ]);
    const p = await painel(a.ator);
    expect(p.atencao?.documentos).toEqual({
      vencidos: 1,
      vencendo: 1,
      sem: 0,
    });
    expect(p.comece.nada).toBe(false);
    expect((await listarAlertas(a.ator, { tipo: "extintor" })).total).toBe(0);

    await op.editarVistoria(
      a.ator,
      passada.id,
      {
        versao: 1,
        data: somarDias(hoje, -1),
        tipo: "bombeiros",
        resultado: "nao_realizada",
      },
      ip,
    );
    await op.arquivarVistoria(a.ator, limite.id, { versao: 1 }, ip);
    expect(await nosAlertas(a.ator)).toEqual([]);
  });

  it("processo fechado, arquivado ou prédio fora de uso: nem alerta nem vistoria nova", async () => {
    const a = await empresa();
    await op.marcarVistoria(a.ator, nova(a.processoId), ip);
    const tentar = () =>
      recusa(() => op.marcarVistoria(a.ator, nova(a.processoId), ip));

    await arquivarEdificacao(a.ator, a.sede, true, ip);
    expect(await nosAlertas(a.ator)).toEqual([]);
    expect(await tentar()).toBe("O prédio deste processo está arquivado.");
    await arquivarEdificacao(a.ator, a.sede, false, ip);

    const mudar = (versao: number, situacao: string) =>
      processos.atualizarProcesso(
        a.ator,
        a.processoId,
        { versao, situacao },
        ip,
      );
    await mudar(1, "encerrado");
    expect(await nosAlertas(a.ator)).toEqual([]);
    expect(await tentar()).toBe(
      "Este processo não está em aberto. Reabra-o antes.",
    );
    await mudar(2, "em_analise");
    expect(await nosAlertas(a.ator)).toHaveLength(1);

    await processos.arquivarProcesso(a.ator, a.processoId, { versao: 3 }, ip);
    expect(await nosAlertas(a.ator)).toEqual([]);
    expect(await tentar()).toBe("Este processo está arquivado.");
  });

  it("o teto por processo conta as arquivadas", async () => {
    const a = await empresa();
    await comContexto(a.ator, (tx) =>
      tx.insert(vistoria).values(
        Array.from({ length: VISTORIAS_POR_PROCESSO }, () => ({
          organizacaoId: a.ator.organizacaoId,
          processoId: a.processoId,
          data: hoje,
          tipo: "interna" as const,
          chave: randomUUID(),
          envio: "x",
          arquivadoEm: new Date(),
        })),
      ),
    );
    expect(
      await recusa(() => op.marcarVistoria(a.ator, nova(a.processoId), ip)),
    ).toMatch(/chegou a 50 vistorias/);
  });
});
