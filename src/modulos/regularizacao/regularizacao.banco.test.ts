import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import {
  contarAlertas,
  levantar,
  listarAlertas,
  temAlertas,
} from "@/modulos/alertas/consulta";
import { numerosDosAlertas } from "@/modulos/alertas/regras";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { arquivarUnidade, criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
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
import { MUDOU, SEM_ESTE, SEM_ESTE_PREDIO } from "./comum";
import * as consulta from "./consulta";
import * as op from "./operacoes";
import {
  DIAS_DE_AVISO,
  DOCUMENTOS_POR_EDIFICACAO,
  DOCUMENTOS_POR_EMPRESA,
  DOCUMENTOS_POR_PESSOA_POR_DIA,
} from "./regras";
import { documentoDeRegularizacao as documento } from "./schema";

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

/** Matriz com Sede e Anexo, e Filial com Galpão. */
async function empresa() {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Regular",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(usuarioId);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const filial = await criarUnidade(ator, "Filial", ip);
  const predio = async (unidadeId: string, nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  return {
    ator,
    unidadeId: matriz.id,
    filialId: filial.id,
    sede: await predio(matriz.id, "Sede"),
    anexo: await predio(matriz.id, "Anexo"),
    galpao: await predio(filial.id, "Galpão"),
  };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

type Onde = { unidadeId?: string; edificacaoId?: string };

/** Alguém com cargos próprios: num prédio, numa unidade ou na empresa. */
async function pessoa(
  e: Empresa,
  permissoes: string[],
  onde: Onde = {},
  /** Um segundo cargo, em outro lugar. */
  mais?: [string[], Onde],
): Promise<Ator> {
  const usuarioId = await conta();
  const { organizacaoId } = e.ator;
  const [m] = await comContexto(e.ator, (tx) =>
    tx
      .insert(membro)
      .values({ organizacaoId, usuarioId, nome: "Pessoa" })
      .returning(),
  );
  for (const [quais, lugar] of [
    [permissoes, onde] as const,
    ...(mais ? [mais] : []),
  ]) {
    const { id: cargoId } = await criarCargo(
      e.ator,
      {
        nome: `Cargo ${randomUUID().slice(0, 8)}`,
        descricao: "",
        permissoes: [...quais],
      },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: lugar.unidadeId ?? (lugar.edificacaoId ? e.unidadeId : null),
        edificacaoId: lugar.edificacaoId ?? null,
      }),
    );
  }
  return atorDe(usuarioId);
}

const novo = (edificacaoId: string, mais: Partial<op.NovoDocumento> = {}) => ({
  chave: randomUUID(),
  edificacaoId,
  tipo: "laudo",
  numero: "12/2026",
  orgao: "CBMGO",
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
    const [d] = await tx.select().from(documento).where(eq(documento.id, id));
    return d;
  });

const registros = (ator: Ator, id: string) =>
  comContexto(ator, (tx) =>
    tx
      .select({ acao: auditoria.acao, dados: auditoria.dados })
      .from(auditoria)
      .where(eq(auditoria.alvoId, id))
      .orderBy(auditoria.criadoEm, auditoria.id),
  );

describe("documentos de regularização", () => {
  let e: Empresa;
  let outra: Empresa;
  beforeAll(async () => {
    e = await empresa();
    outra = await empresa();
  }, 120_000);

  it("registra, e a auditoria não leva o texto livre", async () => {
    const { id } = await op.registrarDocumento(
      e.ator,
      novo(e.sede, {
        tipo: "pscip",
        emitidoEm: "2024-03-01",
        observacao: "Projeto aprovado com ressalva",
      }),
      ip,
    );
    expect(await ler(e.ator, id)).toMatchObject({
      tipo: "pscip",
      numero: "12/2026",
      orgao: "CBMGO",
      emitidoEm: "2024-03-01",
      venceEm: null,
      versao: 1,
      edificacaoId: e.sede,
    });
    const [r] = await registros(e.ator, id);
    expect(r.acao).toBe("documento.registrado");
    expect(r.dados).toEqual({
      tipo: "pscip",
      edificacaoId: e.sede,
      emitidoEm: "2024-03-01",
      venceEm: null,
    });
    expect(JSON.stringify(r.dados)).not.toMatch(/12\/2026|CBMGO|ressalva/);
  });

  it("o mesmo envio de novo não registra outra vez; outro pedido na mesma chave é recusado", async () => {
    const pedido = novo(e.sede);
    const a = await op.registrarDocumento(e.ator, pedido, ip);
    const b = await op.registrarDocumento(e.ator, pedido, ip);
    expect(b.id).toBe(a.id);
    expect(await registros(e.ator, a.id)).toHaveLength(1);
    await expect(
      op.registrarDocumento(e.ator, { ...pedido, numero: "outro" }, ip),
    ).rejects.toBeInstanceOf(op.JaRegistrado);
    // Dois envios juntos da mesma chave: um documento só.
    const junto = novo(e.sede);
    const [x, y] = await Promise.all([
      op.registrarDocumento(e.ator, junto, ip),
      op.registrarDocumento(e.ator, junto, ip),
    ]);
    expect(x.id).toBe(y.id);
  });

  it("a chave de outra empresa não devolve nem atrapalha", async () => {
    const pedido = novo(e.sede);
    const a = await op.registrarDocumento(e.ator, pedido, ip);
    const b = await op.registrarDocumento(
      outra.ator,
      { ...pedido, edificacaoId: outra.sede },
      ip,
    );
    expect(b.id).not.toBe(a.id);
  });

  it("campo errado volta com o nome do campo", async () => {
    const campo = async (mais: Partial<op.NovoDocumento>) => {
      try {
        await op.registrarDocumento(e.ator, novo(e.sede, mais), ip);
        return "ok";
      } catch (erro) {
        return (erro as { campo?: string }).campo;
      }
    };
    expect(await campo({ tipo: "alvara" })).toBe("tipo");
    expect(await campo({ edificacaoId: "x" })).toBe("edificacaoId");
    expect(await campo({ numero: "a".repeat(61) })).toBe("numero");
    expect(await campo({ emitidoEm: somarDias(hoje, 1) })).toBe("emitidoEm");
    expect(
      await campo({ emitidoEm: "2026-01-01", venceEm: "2025-01-01" }),
    ).toBe("venceEm");
  });

  describe("quem vê e quem cuida", () => {
    let leitor: Ator;
    let gestorDoAnexo: Ator;
    let gestorDaFilial: Ator;
    let semArea: Ator;
    let naSede: string;
    let noAnexo: string;
    beforeAll(async () => {
      leitor = await pessoa(e, ["regularizacao.ver"], { edificacaoId: e.sede });
      gestorDoAnexo = await pessoa(e, ["regularizacao.gerir"], {
        edificacaoId: e.anexo,
      });
      gestorDaFilial = await pessoa(e, ["regularizacao.gerir"], {
        unidadeId: e.filialId,
      });
      semArea = await pessoa(e, ["equipamentos.ver"]);
      naSede = (await op.registrarDocumento(e.ator, novo(e.sede), ip)).id;
      noAnexo = (await op.registrarDocumento(e.ator, novo(e.anexo), ip)).id;
    }, 120_000);

    it("a lista traz só os prédios do alcance, e a contagem também", async () => {
      const doLeitor = await consulta.listarDocumentos(leitor, {
        situacao: "todos",
      });
      expect(doLeitor.itens.length).toBeGreaterThan(0);
      expect(new Set(doLeitor.itens.map((d) => d.edificacaoId))).toEqual(
        new Set([e.sede]),
      );
      expect(doLeitor.total).toBe(doLeitor.itens.length);
      expect(doLeitor.itens.every((d) => !d.gerir)).toBe(true);
      expect(doLeitor.edificacoes).toEqual([
        expect.objectContaining({ id: e.sede, gerir: false }),
      ]);

      const doGestor = await consulta.listarDocumentos(gestorDoAnexo, {
        situacao: "todos",
        // Pedir o prédio alheio não abre nada.
        edificacaoId: e.sede,
      });
      expect(doGestor.itens).toEqual([]);
      expect(doGestor.total).toBe(0);
      expect(doGestor.edificacoes).toEqual([
        expect.objectContaining({ id: e.anexo, gerir: true }),
      ]);
      const doAnexo = await consulta.listarDocumentos(gestorDoAnexo);
      expect(doAnexo.itens.map((d) => d.id)).toEqual([noAnexo]);
      expect(doAnexo.itens[0].gerir).toBe(true);

      // Na unidade toda: os prédios de dentro, e nada da outra unidade.
      const daFilial = await consulta.listarDocumentos(gestorDaFilial);
      expect(daFilial.edificacoes.map((p) => p.id)).toEqual([e.galpao]);
      expect(daFilial.itens).toEqual([]);
    });

    it("sem a área, nada: nem lista nem ação", async () => {
      await expect(consulta.listarDocumentos(semArea)).rejects.toThrow(
        /permissão/i,
      );
      expect(
        await recusa(() => op.registrarDocumento(semArea, novo(e.sede), ip)),
      ).toMatch(/permissão/i);
      expect(
        await recusa(() =>
          op.arquivarDocumento(semArea, naSede, { versao: 1 }, ip),
        ),
      ).toMatch(/permissão/i);
    });

    it("prédio fora do alcance responde como prédio que não existe", async () => {
      const fora = await recusa(() =>
        op.registrarDocumento(gestorDoAnexo, novo(e.sede), ip),
      );
      const inexistente = await recusa(() =>
        op.registrarDocumento(gestorDoAnexo, novo(randomUUID()), ip),
      );
      const deOutraEmpresa = await recusa(() =>
        op.registrarDocumento(gestorDoAnexo, novo(outra.sede), ip),
      );
      expect(fora).toBe(SEM_ESTE_PREDIO);
      expect(inexistente).toBe(fora);
      expect(deOutraEmpresa).toBe(fora);
    });

    it("documento fora do alcance responde como documento que não existe, em toda ação", async () => {
      const deOutra = (
        await op.registrarDocumento(outra.ator, novo(outra.sede), ip)
      ).id;
      for (const id of [naSede, randomUUID(), deOutra]) {
        const respostas = [
          await recusa(() =>
            op.editarDocumento(gestorDoAnexo, id, { versao: 1 }, ip),
          ),
          await recusa(() =>
            op.arquivarDocumento(gestorDoAnexo, id, { versao: 1 }, ip),
          ),
          await recusa(() =>
            op.reativarDocumento(gestorDoAnexo, id, { versao: 1 }, ip),
          ),
          // Nem a versão errada muda a resposta.
          await recusa(() =>
            op.editarDocumento(gestorDoAnexo, id, { versao: 99 }, ip),
          ),
        ];
        expect(respostas).toEqual([SEM_ESTE, SEM_ESTE, SEM_ESTE, SEM_ESTE]);
      }
      expect((await ler(e.ator, naSede)).versao).toBe(1);
    });

    it("quem só vê ouve que não tem permissão, e nada muda", async () => {
      // O leitor tem a área só para ver: nem chega ao documento.
      for (const versao of [1, 99]) {
        expect(
          await recusa(() =>
            op.editarDocumento(leitor, naSede, { versao, numero: "x" }, ip),
          ),
        ).toMatch(/permissão/i);
      }
      // Vê a empresa e cuida só do Anexo: vê o documento da Sede, não mexe
      // nele nem registra lá; e ouve "sem permissão", não "não existe".
      const misto = await pessoa(e, ["regularizacao.ver"], {}, [
        ["regularizacao.gerir"],
        { edificacaoId: e.anexo },
      ]);
      expect(
        await recusa(() =>
          op.editarDocumento(misto, naSede, { versao: 1, numero: "x" }, ip),
        ),
      ).toMatch(/permissão/i);
      for (const acao of [
        () => op.arquivarDocumento(misto, naSede, { versao: 1 }, ip),
        () => op.reativarDocumento(misto, naSede, { versao: 1 }, ip),
        () => op.registrarDocumento(misto, novo(e.sede), ip),
      ]) {
        expect(await recusa(acao)).toMatch(/permissão/i);
      }
      // No Anexo, onde cuida, registra.
      await op.registrarDocumento(misto, novo(e.anexo), ip);
      expect(await ler(e.ator, naSede)).toMatchObject({
        versao: 1,
        numero: "12/2026",
      });
    });

    it("quem cuida do prédio edita, arquiva e reativa; o de outro prédio não", async () => {
      await op.editarDocumento(
        gestorDoAnexo,
        noAnexo,
        { versao: 1, numero: "99/2026", orgao: "CBMGO", venceEm: "2030-01-01" },
        ip,
      );
      expect(await ler(e.ator, noAnexo)).toMatchObject({
        versao: 2,
        numero: "99/2026",
        venceEm: "2030-01-01",
      });
      const [, editado] = await registros(e.ator, noAnexo);
      expect(editado).toEqual({
        acao: "documento.editado",
        dados: {
          tipo: "laudo",
          edificacaoId: e.anexo,
          campos: ["numero", "venceEm"],
          antes: { venceEm: null },
          depois: { venceEm: "2030-01-01" },
        },
      });
    });
  });

  it("versão velha é recusada; salvar igual não grava nem audita", async () => {
    const { id } = await op.registrarDocumento(e.ator, novo(e.sede), ip);
    const iguais = { numero: "12/2026", orgao: "CBMGO" };
    expect(
      await op.editarDocumento(e.ator, id, { versao: 1, ...iguais }, ip),
    ).toEqual({ mudou: false });
    expect(await registros(e.ator, id)).toHaveLength(1);
    await op.editarDocumento(e.ator, id, { versao: 1, numero: "13" }, ip);
    expect(
      await recusa(() =>
        op.editarDocumento(e.ator, id, { versao: 1, numero: "14" }, ip),
      ),
    ).toBe(MUDOU);
    expect(
      await recusa(() => op.arquivarDocumento(e.ator, id, { versao: 1 }, ip)),
    ).toBe(MUDOU);
    // Dois arquivamentos juntos com a mesma versão: um só vale.
    const juntos = await Promise.all(
      [0, 1].map(() =>
        recusa(() => op.arquivarDocumento(e.ator, id, { versao: 2 }, ip)),
      ),
    );
    expect(juntos.sort()).toEqual([MUDOU, "ok"].sort());
    expect(
      (await registros(e.ator, id)).filter(
        (r) => r.acao === "documento.arquivado",
      ),
    ).toHaveLength(1);
    // Arquivado não se edita; reativado, sim.
    expect(
      await recusa(() =>
        op.editarDocumento(e.ator, id, { versao: 3, numero: "15" }, ip),
      ),
    ).toMatch(/arquivado/);
    await op.reativarDocumento(e.ator, id, { versao: 3 }, ip);
    expect(await ler(e.ator, id)).toMatchObject({
      arquivadoEm: null,
      versao: 4,
    });
  });

  describe("renovação", () => {
    it("AVCB novo com um em vigor pede a confirmação, sem gravar; confirmado, substitui", async () => {
      const antigo = await op.registrarDocumento(
        e.ator,
        novo(e.galpao, {
          tipo: "avcb",
          numero: "1/2023",
          venceEm: "2026-01-01",
        }),
        ip,
      );
      const pedido = novo(e.galpao, {
        tipo: "avcb",
        numero: "2/2026",
        venceEm: "2029-01-01",
      });
      const erro = await op
        .registrarDocumento(e.ator, pedido, ip)
        .catch((x: unknown) => x);
      expect(erro).toBeInstanceOf(op.HaAnterior);
      expect((erro as op.HaAnterior).anterior).toEqual({
        id: antigo.id,
        versao: 1,
        nome: "AVCB nº 1/2023",
        venceEm: "2026-01-01",
      });
      expect(
        (await consulta.listarDocumentos(e.ator, { edificacaoId: e.galpao }))
          .total,
      ).toBe(1);

      // Com a versão que a tela não viu: recusa, e nada muda.
      expect(
        await recusa(() =>
          op.registrarDocumento(
            e.ator,
            { ...pedido, substituiId: antigo.id, substituiVersao: 7 },
            ip,
          ),
        ),
      ).toBe(MUDOU);
      // A mesma chave serve depois da confirmação.
      const { id } = await op.registrarDocumento(
        e.ator,
        { ...pedido, substituiId: antigo.id, substituiVersao: 1 },
        ip,
      );
      expect(await ler(e.ator, antigo.id)).toMatchObject({
        substituidoPor: id,
        versao: 2,
      });
      const [r] = await registros(e.ator, id);
      expect(r.dados).toMatchObject({ substituiu: antigo.id });

      const lista = await consulta.listarDocumentos(e.ator, {
        edificacaoId: e.galpao,
        situacao: "todos",
      });
      expect(
        lista.itens.map((d) => [d.id, d.situacao, d.substituidoPor]),
      ).toEqual(
        expect.arrayContaining([
          [id, "em_dia", null],
          [antigo.id, "substituido", { id, nome: "AVCB nº 2/2026" }],
        ]),
      );
      // Sem filtro, só o que vale.
      expect(
        (
          await consulta.listarDocumentos(e.ator, { edificacaoId: e.galpao })
        ).itens.map((d) => d.id),
      ).toEqual([id]);

      // Arquivar a renovação devolve o anterior: o prédio não fica sem nada.
      await op.arquivarDocumento(e.ator, id, { versao: 1 }, ip);
      expect(await ler(e.ator, antigo.id)).toMatchObject({
        substituidoPor: null,
        versao: 3,
      });
      // E reativá-la ao lado do antigo, não: um AVCB em vigor por prédio.
      expect(
        await recusa(() => op.reativarDocumento(e.ator, id, { versao: 2 }, ip)),
      ).toMatch(/Já há um AVCB em vigor/);
    });

    it("arquivar o do meio de uma cadeia não ressuscita o primeiro", async () => {
      const t = await empresa();
      const avcb = (mais: Partial<op.NovoDocumento>) =>
        op.registrarDocumento(
          t.ator,
          novo(t.sede, { tipo: "avcb", ...mais }),
          ip,
        );
      const a = await avcb({ venceEm: "2020-01-01" });
      const b = await avcb({
        venceEm: "2023-01-01",
        substituiId: a.id,
        substituiVersao: 1,
      });
      const c = await avcb({
        venceEm: somarDias(hoje, 900),
        substituiId: b.id,
        substituiVersao: 1,
      });
      const emVigor = async () =>
        (
          await consulta.listarDocumentos(t.ator, { edificacaoId: t.sede })
        ).itens.map((d) => d.id);
      await op.arquivarDocumento(t.ator, b.id, { versao: 2 }, ip);
      // O primeiro segue substituído, agora pelo atual; só o atual vale.
      expect(await ler(t.ator, a.id)).toMatchObject({ substituidoPor: c.id });
      expect(await emVigor()).toEqual([c.id]);
      expect(await consulta.documentosQueVencem(t.ator, {}, hoje)).toEqual([]);
      const arquivamento = (await registros(t.ator, b.id)).at(-1);
      expect(arquivamento?.dados).not.toHaveProperty("voltaram");
      // Arquivado o atual, aí sim o primeiro volta, e vencido: vira alerta.
      await op.arquivarDocumento(t.ator, c.id, { versao: 1 }, ip);
      expect(await emVigor()).toEqual([a.id]);
      expect(
        (await consulta.documentosQueVencem(t.ator, {}, hoje)).map((d) => d.id),
      ).toEqual([a.id]);
      expect((await registros(t.ator, c.id)).at(-1)?.dados).toMatchObject({
        voltaram: [a.id],
      });
      // O do meio, arquivado, passa a apontar para quem voltou: reativado,
      // continua substituído, e só um vale.
      expect(await ler(t.ator, b.id)).toMatchObject({ substituidoPor: a.id });
      await op.reativarDocumento(t.ator, b.id, { versao: 4 }, ip);
      expect(await emVigor()).toEqual([a.id]);
    });

    it("reativar o do meio e arquivar o atual não deixa dois em vigor", async () => {
      const t = await empresa();
      const avcb = (mais: Partial<op.NovoDocumento> = {}) =>
        op.registrarDocumento(
          t.ator,
          novo(t.sede, { tipo: "avcb", ...mais }),
          ip,
        );
      const a = await avcb();
      const b = await avcb({ substituiId: a.id, substituiVersao: 1 });
      const c = await avcb({ substituiId: b.id, substituiVersao: 1 });
      await op.arquivarDocumento(t.ator, b.id, { versao: 2 }, ip);
      // Reativado, o do meio segue substituído pelo atual.
      await op.reativarDocumento(t.ator, b.id, { versao: 3 }, ip);
      expect(await ler(t.ator, b.id)).toMatchObject({
        arquivadoEm: null,
        substituidoPor: c.id,
      });
      await op.arquivarDocumento(t.ator, c.id, { versao: 1 }, ip);
      // Volta um só, o mais novo; o primeiro passa a apontar para ele.
      const emVigor = await consulta.listarDocumentos(t.ator, {
        edificacaoId: t.sede,
      });
      expect(emVigor.itens.map((d) => d.id)).toEqual([b.id]);
      expect(await ler(t.ator, a.id)).toMatchObject({ substituidoPor: b.id });
      expect((await registros(t.ator, c.id)).at(-1)?.dados).toMatchObject({
        voltaram: [b.id],
      });
      // E no banco: nunca dois AVCBs em vigor no prédio.
      const [{ quantos }] = await comContexto(t.ator, (tx) =>
        tx
          .select({ quantos: sql<number>`count(*)::int` })
          .from(documento)
          .where(
            sql`${documento.edificacaoId} = ${t.sede} and ${documento.tipo} = 'avcb'
                and ${documento.arquivadoEm} is null and ${documento.substituidoPor} is null`,
          ),
      );
      expect(quantos).toBe(1);
    });

    it("laudos substituídos voltam todos quando o novo é arquivado", async () => {
      const t = await empresa();
      const a = await op.registrarDocumento(t.ator, novo(t.sede), ip);
      const b = await op.registrarDocumento(t.ator, novo(t.sede), ip);
      const c = await op.registrarDocumento(
        t.ator,
        novo(t.sede, { substituiId: a.id, substituiVersao: 1 }),
        ip,
      );
      await op.arquivarDocumento(t.ator, c.id, { versao: 1 }, ip);
      const emVigor = await consulta.listarDocumentos(t.ator, {
        edificacaoId: t.sede,
      });
      expect(emVigor.itens.map((d) => d.id).sort()).toEqual(
        [a.id, b.id].sort(),
      );
    });

    it("não substitui documento de outro prédio, de outro tipo, arquivado nem de outra empresa", async () => {
      const doAnexo = await op.registrarDocumento(
        e.ator,
        novo(e.anexo, { tipo: "clcb" }),
        ip,
      );
      const laudo = await op.registrarDocumento(e.ator, novo(e.sede), ip);
      const arquivado = await op.registrarDocumento(
        e.ator,
        novo(e.sede, { tipo: "clcb" }),
        ip,
      );
      await op.arquivarDocumento(e.ator, arquivado.id, { versao: 1 }, ip);
      const deOutra = await op.registrarDocumento(
        outra.ator,
        novo(outra.sede, { tipo: "clcb" }),
        ip,
      );
      for (const [substituiId, substituiVersao] of [
        [doAnexo.id, 1],
        [laudo.id, 1],
        [arquivado.id, 2],
        [deOutra.id, 1],
        ["torto", 1],
      ] as const) {
        expect(
          await recusa(() =>
            op.registrarDocumento(
              e.ator,
              novo(e.sede, { tipo: "clcb", substituiId, substituiVersao }),
              ip,
            ),
          ),
        ).toBe(MUDOU);
      }
      expect((await ler(e.ator, doAnexo.id)).substituidoPor).toBeNull();
      expect((await ler(outra.ator, deOutra.id)).substituidoPor).toBeNull();
    });

    it("laudos convivem; dois AVCBs enviados juntos, só um entra sem confirmação", async () => {
      const a = await op.registrarDocumento(e.ator, novo(e.anexo), ip);
      const b = await op.registrarDocumento(e.ator, novo(e.anexo), ip);
      expect(a.id).not.toBe(b.id);
      const respostas = await Promise.all(
        [0, 1].map(() =>
          op
            .registrarDocumento(e.ator, novo(e.anexo, { tipo: "avcb" }), ip)
            .then(
              () => "ok",
              (x: unknown) => (x instanceof op.HaAnterior ? "anterior" : "?"),
            ),
        ),
      );
      expect(respostas.sort()).toEqual(["anterior", "ok"]);
    });
  });

  // Arquivar, reativar e renovar em qualquer ordem, numa cadeia de 3 e de 4:
  // depois de cada passo, no máximo um em vigor por prédio e tipo, e ninguém
  // que não esteja arquivado aponta para um arquivado.
  describe.each([
    { cadeia: 3, passos: 4 },
    { cadeia: 4, passos: 3 },
  ])("cadeia de $cadeia AVCBs, toda sequência de $passos passos", ({
    cadeia,
    passos,
  }) => {
    it("nunca há dois em vigor, nem documento valendo atrás de um arquivado", async () => {
      const t = await empresa();
      const dono = new Client({ connectionString: urlDoDono() });
      await dono.connect();
      const estado = async () =>
        (
          await dono.query<{
            id: string;
            versao: number;
            arquivado: boolean;
            por: string | null;
          }>(
            `select id, versao, arquivado_em is not null as arquivado, substituido_por as por
             from documento_de_regularizacao where edificacao_id = $1 order by criado_em, id`,
            [t.sede],
          )
        ).rows;
      const renovar = async () => {
        const [vale] = (await estado()).filter((d) => !d.arquivado && !d.por);
        await op.registrarDocumento(
          t.ator,
          novo(t.sede, {
            tipo: "avcb",
            ...(vale && { substituiId: vale.id, substituiVersao: vale.versao }),
          }),
          ip,
        );
      };
      // Cada passo: mexer no i-ésimo da cadeia (arquiva o que não está
      // arquivado, reativa o que está) ou renovar.
      const opcoes = cadeia + 1;
      const total = opcoes ** passos;
      let recusas = 0;
      try {
        for (let n = 0; n < total; n++) {
          // O dono do banco pode apagar: cada sequência parte do zero.
          await dono.query(
            "delete from documento_de_regularizacao where edificacao_id = $1",
            [t.sede],
          );
          // São centenas de registros: os de antes saem da conta do dia.
          await dono.query(
            `update auditoria set criado_em = criado_em - interval '2 days'
             where organizacao_id = $1 and acao = 'documento.registrado'`,
            [t.ator.organizacaoId],
          );
          for (let i = 0; i < cadeia; i++) await renovar();
          const ids = (await estado()).map((d) => d.id);
          const sequencia: string[] = [];
          let resto = n;
          for (let p = 0; p < passos; p++) {
            const escolha = resto % opcoes;
            resto = Math.floor(resto / opcoes);
            try {
              if (escolha === cadeia) {
                sequencia.push("renova");
                await renovar();
              } else {
                const atual = (await estado()).find(
                  (d) => d.id === ids[escolha],
                );
                if (!atual) throw new Error("sumiu");
                sequencia.push(
                  `${atual.arquivado ? "reativa" : "arquiva"} ${"ABCD"[escolha]}`,
                );
                await (atual.arquivado
                  ? op.reativarDocumento
                  : op.arquivarDocumento)(
                  t.ator,
                  atual.id,
                  { versao: atual.versao },
                  ip,
                );
              }
            } catch (erro) {
              // Recusa de regra é resposta; erro do banco, não.
              if (!(erro instanceof RegraDeNegocio)) {
                throw new Error(
                  `${sequencia.join(", ")}: ${(erro as Error).message}`,
                );
              }
              recusas += 1;
            }
            const depois = await estado();
            const arquivados = new Set(
              depois.filter((d) => d.arquivado).map((d) => d.id),
            );
            const resumo = {
              sequencia: sequencia.join(", "),
              emVigor: depois.filter((d) => !d.arquivado && !d.por).length,
              atrasDeArquivado: depois.filter(
                (d) => !d.arquivado && d.por && arquivados.has(d.por),
              ).length,
            };
            const haVivo = depois.some((d) => !d.arquivado);
            expect(resumo).toEqual({
              sequencia: resumo.sequencia,
              // Com algum não arquivado, exatamente um vale.
              emVigor: haVivo ? 1 : 0,
              atrasDeArquivado: 0,
            });
          }
        }
      } finally {
        await dono.end();
      }
      // Reativar ao lado de outro em vigor é recusado: a regra age.
      expect(recusas).toBeGreaterThan(0);
    }, 300_000);
  });

  it("o banco recusa dois AVCBs em vigor no mesmo prédio, e deixa laudos e outro prédio", async () => {
    const t = await empresa();
    const linha = (edificacaoId: string, tipo: string, mais = {}) => ({
      organizacaoId: t.ator.organizacaoId,
      edificacaoId,
      tipo,
      chave: randomUUID(),
      envio: "x",
      ...mais,
    });
    const inserir = (...linhas: ReturnType<typeof linha>[]) =>
      comContexto(t.ator, (tx) => tx.insert(documento).values(linhas));
    await inserir(
      linha(t.sede, "avcb"),
      linha(t.sede, "clcb"),
      linha(t.anexo, "avcb"),
      linha(t.sede, "laudo"),
      linha(t.sede, "laudo"),
      linha(t.sede, "avcb", { arquivadoEm: new Date() }),
    );
    await expect(inserir(linha(t.sede, "avcb"))).rejects.toMatchObject({
      code: "23505",
      constraint: "documento_de_regularizacao_um_em_vigor_uq",
    });
    await expect(inserir(linha(t.sede, "clcb"))).rejects.toMatchObject({
      code: "23505",
    });
    // Reativar por fora da regra também bate no índice.
    await expect(
      comContexto(t.ator, (tx) =>
        tx
          .update(documento)
          .set({ arquivadoEm: null })
          .where(
            sql`${documento.edificacaoId} = ${t.sede} and ${documento.tipo} = 'avcb'`,
          ),
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("prédio arquivado não recebe documento", async () => {
    const { id } = await criarEdificacao(
      e.ator,
      { unidadeId: e.unidadeId, nome: "Velho", pavimentos: ["Térreo"] },
      ip,
    );
    const doc = await op.registrarDocumento(
      e.ator,
      novo(id, { venceEm: "2020-01-01" }),
      ip,
    );
    await arquivarEdificacao(e.ator, id, true, ip);
    expect(
      await recusa(() => op.registrarDocumento(e.ator, novo(id), ip)),
    ).toMatch(/arquivada/);
    // E o vencido dele não vira alerta.
    const alertas = await levantar(e.ator, {}, hoje);
    expect(
      alertas.some((a) => a.linha === "documento" && a.documentoId === doc.id),
    ).toBe(false);
  });

  describe("tetos", () => {
    it("por edificação, contando os arquivados e com envios juntos", async () => {
      const t = await empresa();
      await comContexto(t.ator, (tx) =>
        tx.insert(documento).values(
          Array.from({ length: DOCUMENTOS_POR_EDIFICACAO - 1 }, () => ({
            organizacaoId: t.ator.organizacaoId,
            edificacaoId: t.sede,
            tipo: "laudo",
            chave: randomUUID(),
            envio: "x",
            arquivadoEm: new Date(),
          })),
        ),
      );
      const respostas = await Promise.all(
        [0, 1, 2].map(() =>
          recusa(() => op.registrarDocumento(t.ator, novo(t.sede), ip)),
        ),
      );
      expect(respostas.filter((r) => r === "ok")).toHaveLength(1);
      expect(respostas.filter((r) => /chegou a 100/.test(r))).toHaveLength(2);
      // Outro prédio segue livre.
      await op.registrarDocumento(t.ator, novo(t.anexo), ip);
    }, 60_000);

    it("por empresa, contando os arquivados", async () => {
      const t = await empresa();
      await comContexto(t.ator, (tx) =>
        tx.insert(documento).values(
          Array.from({ length: DOCUMENTOS_POR_EMPRESA - 1 }, () => ({
            organizacaoId: t.ator.organizacaoId,
            edificacaoId: t.galpao,
            tipo: "laudo",
            chave: randomUUID(),
            envio: "x",
            arquivadoEm: new Date(),
          })),
        ),
      );
      await op.registrarDocumento(t.ator, novo(t.sede), ip);
      expect(
        await recusa(() => op.registrarDocumento(t.ator, novo(t.anexo), ip)),
      ).toMatch(/A empresa chegou a 5\.000 documentos/);
    }, 60_000);

    it("por pessoa por dia, pela auditoria de hoje", async () => {
      const t = await empresa();
      const { id } = await op.registrarDocumento(t.ator, novo(t.sede), ip);
      const dono = new Client({ connectionString: urlDoDono() });
      await dono.connect();
      try {
        await dono.query(
          `insert into auditoria (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, dados, criado_em)
           select organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, dados, now()
           from auditoria, generate_series(1, $2::int) where alvo_id = $1 and acao = 'documento.registrado'`,
          [id, DOCUMENTOS_POR_PESSOA_POR_DIA - 2],
        );
        await op.registrarDocumento(t.ator, novo(t.sede), ip);
        expect(
          await recusa(() => op.registrarDocumento(t.ator, novo(t.sede), ip)),
        ).toMatch(/Você já registrou 100 documentos hoje/);
        // As de ontem não contam.
        await dono.query(
          `update auditoria set criado_em = criado_em - interval '2 days'
           where organizacao_id = $1 and acao = 'documento.registrado'`,
          [t.ator.organizacaoId],
        );
        await op.registrarDocumento(t.ator, novo(t.sede), ip);
      } finally {
        await dono.end();
      }
    }, 60_000);
  });

  describe("alertas e painel", () => {
    let a: Empresa;
    let vencido: string;
    let noLimite: string;
    beforeAll(async () => {
      a = await empresa();
      const reg = async (
        predio: string,
        venceEm: string | undefined,
        tipo = "laudo",
      ) =>
        (
          await op.registrarDocumento(
            a.ator,
            novo(predio, { tipo, venceEm }),
            ip,
          )
        ).id;
      vencido = await reg(a.sede, somarDias(hoje, -1), "avcb");
      // O prazo vem do mapa: mudar o número de um tipo move a lista, o
      // filtro no banco e os alertas juntos.
      noLimite = await reg(a.anexo, somarDias(hoje, DIAS_DE_AVISO.laudo));
      await reg(a.anexo, somarDias(hoje, DIAS_DE_AVISO.laudo + 1));
      await reg(a.sede, undefined, "art");
      // Substituído e arquivado, vencidos: não se cobra.
      const velho = await reg(a.galpao, "2020-01-01", "clcb");
      await op.registrarDocumento(
        a.ator,
        novo(a.galpao, {
          tipo: "clcb",
          venceEm: somarDias(hoje, 400),
          substituiId: velho,
          substituiVersao: 1,
        }),
        ip,
      );
      const fora = await reg(a.galpao, "2020-01-01");
      await op.arquivarDocumento(a.ator, fora, { versao: 1 }, ip);
      // O Anexo só tem laudo: dispensado, para estes testes olharem só o
      // vencimento. A falta de AVCB tem os testes dela.
      await op.dispensarAvcb(a.ator, a.anexo, ip);
    }, 120_000);

    const documentos = (ator: Ator, lugar = {}) =>
      levantar(ator, lugar, hoje).then((l) =>
        l.flatMap((x) => (x.linha === "documento" ? [x] : [])),
      );

    it("entram o vencido e o que vence dentro do prazo de aviso; o resto não", async () => {
      const lista = await documentos(a.ator);
      expect(lista.map((d) => [d.documentoId, d.quando, d.assunto])).toEqual([
        [vencido, ["passou"], "regularizacao"],
        [noLimite, ["proximos"], "regularizacao"],
      ]);
      expect(lista[0]).toMatchObject({
        documento: "avcb",
        numero: "12/2026",
        edificacaoId: a.sede,
        edificacao: "Sede",
        unidade: "Matriz",
      });
      expect(numerosDosAlertas(lista)).toEqual({
        vencidos: 1,
        atrasados: 0,
        proximos: 1,
        justificativasEsperando: 0,
        problemasSemDecisao: 0,
        gravesNoPrazo: 0,
      });
    });

    it("o Painel conta os vencidos e os que vão vencer, e mostra o vencido", async () => {
      const p = await painel(a.ator);
      expect(p.atencao?.documentos).toEqual({
        vencidos: 1,
        vencendo: 1,
        sem: 0,
      });
      // Com documento vencido não se diz "nada vencido"; na filial, sim.
      expect(p.comece.nada).toBe(false);
      expect(
        (await painel(a.ator, { unidadeId: a.filialId })).comece.nada,
      ).toBe(true);
      expect(p.vencidos?.itens).toEqual([
        expect.objectContaining({
          linha: "documento",
          documentoId: vencido,
          endereco: { unidade: "Matriz", edificacao: "Sede", caminho: [] },
        }),
      ]);
      // Com a unidade escolhida, só os dela.
      const daFilial = await painel(a.ator, { unidadeId: a.filialId });
      expect(daFilial.atencao?.documentos).toEqual({
        vencidos: 0,
        vencendo: 0,
        sem: 0,
      });
      // Sem a área, nem o número.
      const semArea = await pessoa(a, ["equipamentos.ver"]);
      expect((await painel(semArea)).atencao?.documentos).toBeNull();
    });

    it("a situação da lista e o filtro no banco dizem o mesmo", async () => {
      const todos = await consulta.listarDocumentos(
        a.ator,
        { situacao: "todos" },
        hoje,
      );
      const contagem = new Map<string, number>();
      for (const d of todos.itens) {
        contagem.set(d.situacao, (contagem.get(d.situacao) ?? 0) + 1);
      }
      expect(Object.fromEntries(contagem)).toEqual({
        vencido: 1,
        breve: 1,
        em_dia: 2,
        sem_vencimento: 1,
        substituido: 1,
        arquivado: 1,
      });
      for (const [situacao, quantos] of contagem) {
        const so = await consulta.listarDocumentos(a.ator, { situacao }, hoje);
        expect([situacao, so.total]).toEqual([situacao, quantos]);
        expect(so.itens.every((d) => d.situacao === situacao)).toBe(true);
      }
      // O primeiro é o que vence antes.
      expect(
        (await consulta.listarDocumentos(a.ator, {}, hoje)).itens[0].id,
      ).toBe(vencido);
    });

    it("filtro de lugar corta; com tipo de equipamento, documento sai", async () => {
      expect(
        (await documentos(a.ator, { edificacaoId: a.anexo })).map(
          (d) => d.documentoId,
        ),
      ).toEqual([noLimite]);
      expect(await documentos(a.ator, { unidadeId: a.filialId })).toEqual([]);
      expect(await documentos(a.ator, { tipo: "extintor" })).toEqual([]);
      const tela = await listarAlertas(a.ator, { edificacaoId: a.sede });
      expect(
        tela.itens.flatMap((i) => (i.linha === "documento" ? [i] : [])),
      ).toEqual([
        expect.objectContaining({
          documentoId: vencido,
          endereco: { unidade: "Matriz", edificacao: "Sede", caminho: [] },
          pessoa: null,
        }),
      ]);
      expect(
        (await listarAlertas(a.ator, { assunto: "regularizacao" })).total,
      ).toBe(2);
      expect(
        (await listarAlertas(a.ator, { tipo: "extintor" })).itens.some(
          (i) => i.linha === "documento",
        ),
      ).toBe(false);
      expect((await listarAlertas(a.ator, { busca: "avcb" })).total).toBe(1);
      const { numeros: n } = await listarAlertas(a.ator);
      expect(await contarAlertas(a.ator)).toBe(
        Object.values(n).reduce((a, b) => a + b, 0),
      );
    });

    it("quem não vê o prédio não recebe o alerta dele; quem só tem a área abre Alertas", async () => {
      const doAnexo = await pessoa(a, ["regularizacao.ver"], {
        edificacaoId: a.anexo,
      });
      expect(temAlertas(doAnexo)).toBe(true);
      // Quem só cuida também: cuidar inclui ver.
      const soCuida = await pessoa(a, ["regularizacao.gerir"], {
        edificacaoId: a.anexo,
      });
      expect(temAlertas(soCuida)).toBe(true);
      expect((await listarAlertas(soCuida)).total).toBe(1);
      expect(await contarAlertas(soCuida)).toBe(1);
      expect((await documentos(doAnexo)).map((d) => d.documentoId)).toEqual([
        noLimite,
      ]);
      const tela = await listarAlertas(doAnexo);
      expect(tela.total).toBe(1);
      expect(await contarAlertas(doAnexo)).toBe(1);
      expect(tela.opcoes.edificacoes.map((p) => p.id)).toEqual([a.anexo]);
      // Pedir o prédio alheio não traz nada.
      expect(
        (await listarAlertas(doAnexo, { edificacaoId: a.sede })).total,
      ).toBe(0);
      const semArea = await pessoa(a, ["equipamentos.ver"]);
      expect(await documentos(semArea)).toEqual([]);
      const outraEmpresa = await documentos(outra.ator);
      expect(
        outraEmpresa.some((d) => [vencido, noLimite].includes(d.documentoId)),
      ).toBe(false);
    });
  });

  it("com a empresa no teto, a lista, os alertas e o registro não demoram", async () => {
    const t = await empresa();
    const predios = [t.sede, t.anexo, t.galpao];
    // Os três vão passar do teto por prédio: o registro medido é num quarto.
    const { id: livre } = await criarEdificacao(
      t.ator,
      { unidadeId: t.unidadeId, nome: "Livre", pavimentos: ["Térreo"] },
      ip,
    );
    // Um terço vencido, um terço perto, um terço longe; metade fora de vigor.
    await comContexto(t.ator, (tx) =>
      tx.insert(documento).values(
        Array.from({ length: DOCUMENTOS_POR_EMPRESA - 10 }, (_, i) => ({
          organizacaoId: t.ator.organizacaoId,
          // Dentro do teto por prédio só cabem 300: a sonda força o pior caso.
          edificacaoId: predios[i % 3],
          tipo: ["laudo", "art", "outro"][i % 3],
          numero: `${i}/2026`,
          venceEm: somarDias(hoje, (i % 90) - 30),
          chave: randomUUID(),
          envio: "x",
          arquivadoEm: i % 2 ? new Date() : null,
        })),
      ),
    );
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    // Depois de uma carga dessas o banco ainda não refez as estatísticas.
    await dono.query("analyze documento_de_regularizacao");
    await dono.end();
    const medir = async <T>(nome: string, f: () => Promise<T>) => {
      await f();
      const inicio = performance.now();
      const r = await f();
      const ms = performance.now() - inicio;
      console.log(`[sonda] ${nome}: ${ms.toFixed(0)} ms`);
      expect([nome, ms < 400]).toEqual([nome, true]);
      return r;
    };
    const lista = await medir("lista, primeira página", () =>
      consulta.listarDocumentos(t.ator),
    );
    expect(lista.itens).toHaveLength(50);
    expect(lista.total).toBe((DOCUMENTOS_POR_EMPRESA - 10) / 2);
    await medir("lista, página 40 com situação", () =>
      consulta.listarDocumentos(t.ator, { situacao: "arquivado", pagina: 40 }),
    );
    const doPredio = await pessoa(t, ["regularizacao.ver"], {
      edificacaoId: t.anexo,
    });
    await medir("lista de quem vê um prédio", () =>
      consulta.listarDocumentos(doPredio, { situacao: "todos" }),
    );
    const alertas = await medir("alertas", () => levantar(t.ator, {}, hoje));
    expect(alertas.length).toBeGreaterThan(1000);
    await medir("tela de alertas", () => listarAlertas(t.ator));
    await medir("painel", () => painel(t.ator));
    await medir("registrar", () =>
      op.registrarDocumento(t.ator, novo(livre, { tipo: "pscip" }), ip),
    );
  }, 120_000);

  it("a trilha de auditoria mostra o tipo e o prédio, só para quem tem a área", async () => {
    const t = await empresa();
    await op.registrarDocumento(t.ator, novo(t.sede, { tipo: "avcb" }), ip);
    const trilha = await listarAuditoria(t.ator, { area: "regularizacao" });
    expect(trilha.itens.map((i) => [i.acao, i.campos])).toEqual([
      ["documento.registrado", { alvo: "AVCB", onde: "Sede" }],
    ]);
    const semArea = await pessoa(t, ["empresa.auditoria", "equipamentos.ver"]);
    const dele = await listarAuditoria(semArea, {});
    expect(dele.itens.some((i) => i.acao.startsWith("documento."))).toBe(false);
    expect(dele.areas.some((x) => x.id === "regularizacao")).toBe(false);
  });

  it("o banco isola: uma empresa não lê, não altera nem aponta para o documento de outra", async () => {
    const { id } = await op.registrarDocumento(e.ator, novo(e.sede), ip);
    await comContexto(outra.ator, async (tx) => {
      expect(
        await tx.select().from(documento).where(eq(documento.id, id)),
      ).toHaveLength(0);
      expect(
        await tx
          .update(documento)
          .set({ numero: "invadido" })
          .where(eq(documento.id, id))
          .returning(),
      ).toHaveLength(0);
    });
    await expect(
      comContexto(outra.ator, (tx) =>
        tx.insert(documento).values({
          organizacaoId: outra.ator.organizacaoId,
          edificacaoId: e.sede,
          tipo: "laudo",
          chave: randomUUID(),
          envio: "x",
        }),
      ),
    ).rejects.toMatchObject({
      code: "23503",
      constraint: "documento_de_regularizacao_edificacao_fk",
    });
    await expect(
      comContexto(outra.ator, (tx) =>
        tx.insert(documento).values({
          organizacaoId: e.ator.organizacaoId,
          edificacaoId: e.sede,
          tipo: "laudo",
          chave: randomUUID(),
          envio: "x",
        }),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      comContexto(e.ator, (tx) =>
        tx.execute(
          sql`delete from documento_de_regularizacao where id = ${id}`,
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    expect((await ler(e.ator, id)).numero).toBe("12/2026");
  });
});

describe("prédio sem AVCB ou CLCB", () => {
  const faltam = (ator: Ator, lugar = {}) =>
    consulta
      .prediosSemAvcb(ator, lugar)
      .then((l) => l.map((p) => p.edificacao));
  const estado = async (ator: Ator) =>
    Object.fromEntries(
      (await consulta.listarDocumentos(ator)).edificacoes.map((p) => [
        p.nome,
        p.avcb,
      ]),
    );
  const avcb = (predio: string, mais: Partial<op.NovoDocumento> = {}) =>
    novo(predio, { tipo: "avcb", ...mais });

  it("todo prédio falta até ter AVCB ou CLCB; vencido conta, laudo e arquivado não", async () => {
    const a = await empresa();
    expect(await faltam(a.ator)).toEqual(["Galpão", "Anexo", "Sede"]);
    await op.registrarDocumento(a.ator, novo(a.sede), ip);
    expect(await faltam(a.ator)).toContain("Sede");
    // Vencido: o alerta é o do vencimento, e não um segundo.
    const { id } = await op.registrarDocumento(
      a.ator,
      avcb(a.sede, { venceEm: somarDias(hoje, -30) }),
      ip,
    );
    await op.registrarDocumento(a.ator, novo(a.anexo, { tipo: "clcb" }), ip);
    expect(await faltam(a.ator)).toEqual(["Galpão"]);
    expect(await estado(a.ator)).toEqual({
      Sede: "tem",
      Anexo: "tem",
      Galpão: "falta",
    });
    const daSede = (await listarAlertas(a.ator, { edificacaoId: a.sede }))
      .itens;
    expect(daSede.map((i) => i.linha)).toEqual(["documento"]);
    await op.arquivarDocumento(a.ator, id, { versao: 1 }, ip);
    expect(await faltam(a.ator)).toEqual(["Galpão", "Sede"]);
  });

  it("dispensar e voltar a exigir: só ids na auditoria, e pedir de novo não grava", async () => {
    const a = await empresa();
    expect(await op.dispensarAvcb(a.ator, a.sede, ip)).toEqual({ mudou: true });
    expect(await op.dispensarAvcb(a.ator, a.sede, ip)).toEqual({
      mudou: false,
    });
    expect(await faltam(a.ator)).toEqual(["Galpão", "Anexo"]);
    expect((await estado(a.ator)).Sede).toBe("dispensado");
    const [gravado] = await comContexto(a.ator, (tx) =>
      tx.select().from(edificacao).where(eq(edificacao.id, a.sede)),
    );
    expect(gravado.avcbDispensadoPor).toBe(a.ator.usuarioId);
    expect(await op.exigirAvcb(a.ator, a.sede.toUpperCase(), ip)).toEqual({
      mudou: true,
    });
    expect(await op.exigirAvcb(a.ator, a.sede, ip)).toEqual({ mudou: false });
    expect(await faltam(a.ator)).toContain("Sede");
    const feitos = (await registros(a.ator, a.sede)).filter((r) =>
      r.acao.startsWith("edificacao.avcb"),
    );
    expect(feitos).toEqual([
      { acao: "edificacao.avcb_dispensado", dados: null },
      { acao: "edificacao.avcb_exigido", dados: null },
    ]);
    const { itens } = await listarAuditoria(a.ator, { area: "regularizacao" });
    expect(itens[0]).toMatchObject({
      acao: "edificacao.avcb_exigido",
      campos: { alvo: "Sede" },
    });
    // Juntas: uma grava, uma linha de auditoria.
    const juntas = await Promise.all(
      Array.from({ length: 5 }, () => op.dispensarAvcb(a.ator, a.anexo, ip)),
    );
    expect(juntas.filter((r) => r.mudou)).toHaveLength(1);
    expect(
      (await registros(a.ator, a.anexo)).filter((r) =>
        r.acao.startsWith("edificacao.avcb"),
      ),
    ).toEqual([{ acao: "edificacao.avcb_dispensado", dados: null }]);
  });

  it("quem pode: cuidar naquele prédio; de fora ouve que não existe", async () => {
    const a = await empresa();
    const outra = await empresa();
    const soVe = await pessoa(a, ["regularizacao.ver"]);
    const daSede = await pessoa(a, ["regularizacao.gerir"], {
      edificacaoId: a.sede,
    });
    await expect(op.dispensarAvcb(soVe, a.sede, ip)).rejects.toMatchObject({
      name: "AcessoNegado",
    });
    // Vê a empresa toda e cuida só da Sede: no Anexo, não pode.
    const veTudo = await pessoa(a, ["regularizacao.ver"], {}, [
      ["regularizacao.gerir"],
      { edificacaoId: a.sede },
    ]);
    await expect(op.dispensarAvcb(veTudo, a.anexo, ip)).rejects.toMatchObject({
      name: "AcessoNegado",
    });
    for (const [quem, predio] of [
      [daSede, a.anexo],
      [daSede, outra.sede],
      [a.ator, randomUUID()],
      [a.ator, "nao-e-id"],
      [outra.ator, a.sede],
    ] as const) {
      expect(await recusa(() => op.dispensarAvcb(quem, predio, ip))).toBe(
        SEM_ESTE_PREDIO,
      );
    }
    expect(await op.dispensarAvcb(daSede, a.sede, ip)).toEqual({ mudou: true });
    // Nada mudou na outra empresa.
    expect(await faltam(outra.ator)).toEqual(["Galpão", "Anexo", "Sede"]);
    // Prédio arquivado não é cobrado nem se dispensa.
    await arquivarEdificacao(a.ator, a.anexo, true, ip);
    expect(await faltam(a.ator)).toEqual(["Galpão"]);
    expect(await recusa(() => op.dispensarAvcb(a.ator, a.anexo, ip))).toBe(
      SEM_ESTE_PREDIO,
    );
    // Unidade arquivada leva junto os prédios dela: o Galpão sai da lista.
    await arquivarUnidade(a.ator, a.filialId, true, ip);
    expect(await faltam(a.ator)).toEqual([]);
    expect(await recusa(() => op.dispensarAvcb(a.ator, a.galpao, ip))).toBe(
      SEM_ESTE_PREDIO,
    );
  });

  it("nos Alertas e no Painel: só os prédios que a pessoa vê", async () => {
    const a = await empresa();
    const doAnexo = await pessoa(a, ["regularizacao.ver"], {
      edificacaoId: a.anexo,
    });
    const tela = await listarAlertas(doAnexo);
    expect(tela.itens).toEqual([
      expect.objectContaining({
        linha: "sem_documento",
        chave: `sem_avcb:${a.anexo}`,
        assunto: "regularizacao",
        grupo: "passou",
        endereco: { unidade: "Matriz", edificacao: "Anexo", caminho: [] },
        pessoa: null,
      }),
    ]);
    expect(tela.numeros).toEqual({
      vencidos: 0,
      atrasados: 1,
      proximos: 0,
      justificativasEsperando: 0,
      problemasSemDecisao: 0,
      gravesNoPrazo: 0,
    });
    expect(await faltam(doAnexo, { edificacaoId: a.sede })).toEqual([]);
    expect((await listarAlertas(a.ator, { busca: "sem avcb" })).total).toBe(3);
    expect((await listarAlertas(a.ator, { unidadeId: a.filialId })).total).toBe(
      1,
    );
    expect((await listarAlertas(a.ator, { tipo: "extintor" })).total).toBe(0);
    const p = await painel(a.ator);
    expect(p.atencao?.documentos).toEqual({
      vencidos: 0,
      vencendo: 0,
      sem: 3,
    });
    // Com prédio sem AVCB não se diz que não há nada.
    expect(p.comece.nada).toBe(false);
    const semArea = await pessoa(a, ["equipamentos.ver"]);
    expect(await faltam(semArea)).toEqual([]);
    expect((await painel(semArea)).atencao?.documentos).toBeNull();
  });

  it("registrar AVCB ou CLCB tira a dispensa; laudo não mexe", async () => {
    const a = await empresa();
    for (const tipo of ["avcb", "clcb"]) {
      const predio = tipo === "avcb" ? a.sede : a.anexo;
      const nome = tipo === "avcb" ? "Sede" : "Anexo";
      await op.dispensarAvcb(a.ator, predio, ip);
      expect(
        await op.registrarDocumento(a.ator, novo(predio), ip),
      ).not.toHaveProperty("dispensaSaiu");
      expect((await estado(a.ator))[nome]).toBe("dispensado");
      const pedido = novo(predio, { tipo });
      const feito = await op.registrarDocumento(a.ator, pedido, ip);
      expect(feito.dispensaSaiu).toBe(true);
      // O mesmo envio de novo não grava outra linha.
      await op.registrarDocumento(a.ator, pedido, ip);
      expect(
        (await registros(a.ator, predio)).filter(
          (r) => r.acao === "edificacao.avcb_exigido",
        ),
      ).toEqual([{ acao: "edificacao.avcb_exigido", dados: null }]);
      // Arquivado o documento, o prédio falta: não volta a "dispensado".
      await op.arquivarDocumento(a.ator, feito.id, { versao: 1 }, ip);
      expect((await estado(a.ator))[nome]).toBe("falta");
    }
  });

  it("registrar num prédio sem dispensa não diz nem audita nada", async () => {
    const a = await empresa();
    expect(
      await op.registrarDocumento(a.ator, avcb(a.sede), ip),
    ).not.toHaveProperty("dispensaSaiu");
    expect(
      (await registros(a.ator, a.sede)).filter((r) =>
        r.acao.startsWith("edificacao.avcb"),
      ),
    ).toEqual([]);
  });

  it("reativar AVCB ou CLCB também tira a dispensa; laudo não", async () => {
    const a = await empresa();
    for (const [tipo, predio, nome, sai] of [
      ["avcb", a.sede, "Sede", true],
      ["clcb", a.anexo, "Anexo", true],
      ["laudo", a.galpao, "Galpão", false],
    ] as const) {
      const { id } = await op.registrarDocumento(
        a.ator,
        novo(predio, { tipo }),
        ip,
      );
      await op.arquivarDocumento(a.ator, id, { versao: 1 }, ip);
      await op.dispensarAvcb(a.ator, predio, ip);
      expect(await op.reativarDocumento(a.ator, id, { versao: 2 }, ip)).toEqual(
        sai ? { dispensaSaiu: true } : {},
      );
      expect(
        (await registros(a.ator, predio)).filter(
          (r) => r.acao === "edificacao.avcb_exigido",
        ),
      ).toEqual(sai ? [{ acao: "edificacao.avcb_exigido", dados: null }] : []);
      await op.arquivarDocumento(a.ator, id, { versao: 3 }, ip);
      expect((await estado(a.ator))[nome]).toBe(sai ? "falta" : "dispensado");
    }
  });

  it("com AVCB ou CLCB em vigor, vencido ou não, não se dispensa", async () => {
    const a = await empresa();
    await op.registrarDocumento(a.ator, novo(a.galpao), ip);
    expect(await op.dispensarAvcb(a.ator, a.galpao, ip)).toEqual({
      mudou: true,
    });
    for (const [predio, mais] of [
      [a.sede, { tipo: "avcb", venceEm: somarDias(hoje, -1) }],
      [a.anexo, { tipo: "clcb" }],
    ] as const) {
      const { id } = await op.registrarDocumento(
        a.ator,
        novo(predio, mais),
        ip,
      );
      expect(await recusa(() => op.dispensarAvcb(a.ator, predio, ip))).toBe(
        MUDOU,
      );
      await op.arquivarDocumento(a.ator, id, { versao: 1 }, ip);
      expect(await op.dispensarAvcb(a.ator, predio, ip)).toEqual({
        mudou: true,
      });
    }
  });
});
