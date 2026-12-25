import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { listarAlertas } from "@/modulos/alertas/consulta";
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
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { MUDOU, SEM_ESTE_PREDIO } from "./comum";
import { listarProcessos } from "./consulta";
import * as op from "./processos";
import { PROCESSOS_POR_EDIFICACAO } from "./regras";
import { processoDeRegularizacao as processo } from "./schema";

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

/** Matriz com Sede e Anexo. */
async function empresa() {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Processos",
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
  return {
    ator,
    unidadeId: matriz.id,
    sede: await predio("Sede"),
    anexo: await predio("Anexo"),
  };
}

/** Alguém com cargos próprios, num prédio ou na empresa. */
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

const novo = (edificacaoId: string, mais: Partial<op.NovoProcesso> = {}) => ({
  chave: randomUUID(),
  edificacaoId,
  tipo: "avcb",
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

const ler = (ator: Ator, id: string) =>
  comContexto(ator, async (tx) => {
    const [p] = await tx.select().from(processo).where(eq(processo.id, id));
    return p;
  });

const registros = (ator: Ator, id: string) =>
  comContexto(ator, (tx) =>
    tx
      .select({ acao: auditoria.acao, dados: auditoria.dados })
      .from(auditoria)
      .where(eq(auditoria.alvoId, id))
      .orderBy(auditoria.criadoEm, auditoria.id),
  );

const JA_ABERTO = /Já há um processo de AVCB em aberto neste prédio/;

describe("processo de regularização", () => {
  it("abre, muda de situação e arquiva; o texto livre fica fora da auditoria", async () => {
    const a = await empresa();
    const { id } = await op.abrirProcesso(
      a.ator,
      novo(a.sede, { orgao: "CBMGO" }),
      ip,
    );
    expect(await ler(a.ator, id)).toMatchObject({
      tipo: "avcb",
      situacao: "em_elaboracao",
      orgao: "CBMGO",
      versao: 1,
    });
    const mudanca = {
      versao: 1,
      situacao: "em_analise",
      orgao: "CBMGO",
      protocolo: "2026/99",
      protocoladoEm: hoje,
    };
    expect(await op.atualizarProcesso(a.ator, id, mudanca, ip)).toEqual({
      mudou: true,
    });
    expect(
      await recusa(() => op.atualizarProcesso(a.ator, id, mudanca, ip)),
    ).toBe(MUDOU);
    expect(
      await op.atualizarProcesso(a.ator, id, { ...mudanca, versao: 2 }, ip),
    ).toEqual({ mudou: false });
    await op.arquivarProcesso(a.ator, id, { versao: 2 }, ip);
    expect(
      await recusa(() => op.arquivarProcesso(a.ator, id, { versao: 3 }, ip)),
    ).toBe(MUDOU);
    const base = { tipo: "avcb", edificacaoId: a.sede };
    expect(await registros(a.ator, id)).toEqual([
      { acao: "processo.aberto", dados: base },
      {
        acao: "processo.editado",
        dados: { ...base, antes: "em_elaboracao", depois: "em_analise" },
      },
      { acao: "processo.arquivado", dados: base },
    ]);
    const { itens } = await listarAuditoria(a.ator, { area: "regularizacao" });
    expect(itens[0]).toMatchObject({
      acao: "processo.arquivado",
      campos: { alvo: "AVCB", onde: "Sede" },
    });
  });

  it("um em aberto por prédio e tipo, também ao reabrir e quando chegam juntos", async () => {
    const a = await empresa();
    const { id } = await op.abrirProcesso(a.ator, novo(a.sede), ip);
    expect(
      await recusa(() => op.abrirProcesso(a.ator, novo(a.sede), ip)),
    ).toMatch(JA_ABERTO);
    // Outro tipo e outro prédio convivem.
    await op.abrirProcesso(a.ator, novo(a.sede, { tipo: "pscip" }), ip);
    await op.abrirProcesso(a.ator, novo(a.anexo), ip);
    await op.atualizarProcesso(
      a.ator,
      id,
      { versao: 1, situacao: "concluido" },
      ip,
    );
    await op.abrirProcesso(a.ator, novo(a.sede), ip);
    expect(
      await recusa(() =>
        op.atualizarProcesso(
          a.ator,
          id,
          { versao: 2, situacao: "em_analise" },
          ip,
        ),
      ),
    ).toMatch(JA_ABERTO);

    const b = await empresa();
    const juntos = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        op.abrirProcesso(b.ator, novo(b.sede), ip),
      ),
    );
    expect(juntos.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of juntos) {
      if (r.status === "rejected") expect(r.reason.message).toMatch(JA_ABERTO);
    }
  });

  it("o mesmo envio não abre outro; envio mudado é avisado", async () => {
    const a = await empresa();
    const pedido = novo(a.sede);
    const { id } = await op.abrirProcesso(a.ator, pedido, ip);
    expect(await op.abrirProcesso(a.ator, pedido, ip)).toEqual({ id });
    expect(
      await recusa(() =>
        op.abrirProcesso(a.ator, { ...pedido, orgao: "Outro" }, ip),
      ),
    ).toBe(op.JA_ENVIADO);
  });

  it("recusa campo ruim", async () => {
    const a = await empresa();
    for (const mais of [
      { tipo: "laudo" },
      { protocolo: "x".repeat(61) },
      { orgao: "a\u202Eb" },
      { protocoladoEm: somarDias(hoje, 1) },
      { protocoladoEm: "ontem" },
    ]) {
      expect(
        await recusa(() => op.abrirProcesso(a.ator, novo(a.sede, mais), ip)),
      ).not.toBe("ok");
    }
    const { id } = await op.abrirProcesso(a.ator, novo(a.sede), ip);
    expect(
      await recusa(() =>
        op.atualizarProcesso(a.ator, id, { versao: 1, situacao: "x" }, ip),
      ),
    ).toBe("Escolha a situação.");
  });

  it("quem pode: ver para ler, cuidar naquele prédio para gravar; de fora, não existe", async () => {
    const a = await empresa();
    const outra = await empresa();
    const { id } = await op.abrirProcesso(a.ator, novo(a.anexo), ip);
    const veTudo = await pessoa(
      a,
      [["regularizacao.ver"]],
      [["regularizacao.gerir"], a.sede],
    );
    expect((await listarProcessos(veTudo)).itens).toEqual([
      expect.objectContaining({ id, gerir: false, edificacao: "Anexo" }),
    ]);
    for (const f of [
      () => op.abrirProcesso(veTudo, novo(a.anexo, { tipo: "pscip" }), ip),
      () =>
        op.atualizarProcesso(
          veTudo,
          id,
          { versao: 1, situacao: "concluido" },
          ip,
        ),
      () => op.arquivarProcesso(veTudo, id, { versao: 1 }, ip),
    ]) {
      await expect(f()).rejects.toMatchObject({ name: "AcessoNegado" });
    }
    const daSede = await pessoa(a, [["regularizacao.gerir"], a.sede]);
    expect((await listarProcessos(daSede)).total).toBe(0);
    for (const quem of [daSede, outra.ator]) {
      expect(
        await recusa(() => op.arquivarProcesso(quem, id, { versao: 1 }, ip)),
      ).toBe(op.SEM_ESTE_PROCESSO);
      expect(
        await recusa(() => op.abrirProcesso(quem, novo(a.anexo), ip)),
      ).toBe(SEM_ESTE_PREDIO);
    }
    expect((await listarProcessos(outra.ator)).total).toBe(0);
    await expect(
      comContexto(a.ator, (tx) =>
        tx.execute(sql`delete from processo_de_regularizacao`),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("prédio arquivado não recebe processo, e os tetos contam os arquivados", async () => {
    const a = await empresa();
    // O que já existia se encerra e se arquiva mesmo com o prédio fora de uso.
    const { id } = await op.abrirProcesso(a.ator, novo(a.anexo), ip);
    await arquivarEdificacao(a.ator, a.anexo, true, ip);
    expect(
      await op.atualizarProcesso(
        a.ator,
        id,
        { versao: 1, situacao: "encerrado" },
        ip,
      ),
    ).toEqual({ mudou: true });
    await op.arquivarProcesso(a.ator, id, { versao: 2 }, ip);
    expect(
      await recusa(() => op.abrirProcesso(a.ator, novo(a.anexo), ip)),
    ).toMatch(/arquivada/);
    await comContexto(a.ator, (tx) =>
      tx.insert(processo).values(
        Array.from({ length: PROCESSOS_POR_EDIFICACAO }, () => ({
          organizacaoId: a.ator.organizacaoId,
          edificacaoId: a.sede,
          tipo: "avcb",
          chave: randomUUID(),
          envio: "x",
          arquivadoEm: new Date(),
        })),
      ),
    );
    expect(
      await recusa(() => op.abrirProcesso(a.ator, novo(a.sede), ip)),
    ).toMatch(/chegou a 50 processos/);
  });

  it("a linha 'sem AVCB' diz que há processo em andamento", async () => {
    const a = await empresa();
    const marcas = async () =>
      Object.fromEntries(
        (await listarAlertas(a.ator)).itens.flatMap((i) =>
          i.linha === "sem_documento"
            ? [[i.edificacao, i.processoEmAndamento]]
            : [],
        ),
      );
    expect(await marcas()).toEqual({ Sede: false, Anexo: false });
    const { id } = await op.abrirProcesso(
      a.ator,
      novo(a.sede, { tipo: "pscip" }),
      ip,
    );
    expect(await marcas()).toEqual({ Sede: true, Anexo: false });
    await op.atualizarProcesso(
      a.ator,
      id,
      { versao: 1, situacao: "encerrado" },
      ip,
    );
    expect(await marcas()).toEqual({ Sede: false, Anexo: false });
    // Arquivado em aberto também não é andamento.
    const outro = await op.abrirProcesso(a.ator, novo(a.anexo), ip);
    expect(await marcas()).toEqual({ Sede: false, Anexo: true });
    await op.arquivarProcesso(a.ator, outro.id, { versao: 1 }, ip);
    expect(await marcas()).toEqual({ Sede: false, Anexo: false });
  });
});
