import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { arquivarUnidade, criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { suspenderPessoa } from "@/modulos/organizacoes/pessoas";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as consulta from "./consulta";
import * as op from "./operacoes";
import {
  ata,
  ataAssinatura,
  ataDeliberacao,
  ataParticipante,
  ataVersao,
} from "./schema";

vi.mock("server-only", () => ({}));
// `io` é o que a leitura da sessão espera antes de ir ao banco: fora do
// Next resolve na hora.
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  io: async () => {},
}));
vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("@/db/teste/requisicao");
  return nextHeaders;
});
vi.mock("next/navigation", async () => {
  const { nextNavigation } = await import("@/db/teste/requisicao");
  return nextNavigation;
});

const SENHA = "uma-senha-bem-longa";
const HOJE = "2026-12-24";
const DIA = "2026-12-20";
const SUMIU = "Ata não encontrada.";
const usuarios: string[] = [];
let ip = "";

beforeEach(async () => {
  await aguardarEnvios();
  ip = ipAleatorio();
  requisicao.ip = ip;
  requisicao.cookie = "";
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem acesso");
  return contexto.ator;
}

const em = <T>(ator: Ator, fn: Parameters<typeof comContexto<T>>[1]) =>
  comContexto(contextoDe(ator), fn);

/** Como dono do banco: o que a aplicação não tem como fazer. */
async function comoDono(comando: string, valores: string[] = []) {
  const dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
  try {
    await dono.query(comando, valores);
  } finally {
    await dono.end();
  }
}

/** Empresa com a Matriz (prédios P1 e P2) e uma Filial. */
async function empresa() {
  const dona = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(dona.id);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Atas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(dona.id);
  const [{ id: matriz }] = await estruturaDaEmpresa(ator);
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId: matriz, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  const p1 = await predio("P1");
  const p2 = await predio("P2");
  const { id: filial } = await criarUnidade(ator, "Filial", ip);
  return { ator, matriz, filial, p1, p2 };
}
type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com um cargo, com ou sem permissão, em um lugar. */
async function pessoa(
  e: Empresa,
  permissoes: string[],
  unidadeId: string | null = null,
  edificacaoId: string | null = null,
) {
  // Cargo pede ao menos uma permissão: sem nenhuma pedida, uma alheia às atas.
  const { id: cargoId } = await criarCargo(
    e.ator,
    {
      nome: `Cargo ${randomUUID().slice(0, 8)}`,
      descricao: "",
      permissoes: permissoes.length ? permissoes : ["equipamentos.ver"],
    },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  await em(e.ator, async (tx) => {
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

const TEXTO = "Pauta: simulado de abandono.\nFicou decidido adiar.";

const pedido = (e: Empresa, muda: Partial<op.DadosDaAta> = {}) => ({
  chave: randomUUID(),
  data: DIA,
  titulo: "Reunião ordinária",
  texto: TEXTO,
  participantes: [e.ator.membroId],
  deliberacoes: [] as op.DadosDaDeliberacao[],
  ...muda,
});

const criar = async (
  e: Empresa,
  muda: Partial<op.DadosDaAta> = {},
  quem: Ator = e.ator,
) => (await op.criarAta(quem, pedido(e, muda), ip)).id;

/** Rascunho já publicado: fica na versão 2, com o texto na versão 1. */
async function publicada(e: Empresa, muda: Partial<op.DadosDaAta> = {}) {
  const id = await criar(e, muda);
  await op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
  return id;
}

const ficha = (ator: Ator, id: string) => consulta.fichaDaAta(ator, id, HOJE);

const recusa = (fn: () => Promise<unknown>) =>
  fn().then(
    () => "passou",
    (erro: Error) => erro.message,
  );

const linhas = (e: Empresa, id: string) =>
  em(e.ator, async (tx) => ({
    ata: (await tx.select().from(ata).where(eq(ata.id, id)))[0],
    versoes: await tx
      .select()
      .from(ataVersao)
      .where(eq(ataVersao.ataId, id))
      .orderBy(ataVersao.versao),
    assinaturas: await tx
      .select()
      .from(ataAssinatura)
      .where(eq(ataAssinatura.ataId, id)),
    participantes: (
      await tx
        .select()
        .from(ataParticipante)
        .where(eq(ataParticipante.ataId, id))
    ).map((p) => p.membroId),
    registros: (
      await tx.select().from(auditoria).where(eq(auditoria.alvoId, id))
    ).map((r) => r.acao),
  }));

/** Todas as gravações sobre uma ata que já existe. */
const gravacoes = (e: Empresa, quem: Ator, id: string, versao = 1) => [
  () => op.editarAta(quem, { ...pedido(e), id, versao }, ip),
  () => op.excluirAta(quem, { id }, ip),
  () => op.publicarAta(quem, { id, versao }, ip, HOJE),
  () =>
    op.retificarAta(quem, { id, versao, titulo: "Outro", texto: "Outro" }, ip),
  () => op.mudarParticipantes(quem, { id, entram: [], saem: [] }, ip),
  () => op.cancelarAta(quem, { id }, ip),
  () => op.assinarAta(quem, { id, versaoDoTexto: 1 }, ip),
];

let a: Empresa;
let b: Empresa;
beforeAll(async () => {
  ip = ipAleatorio();
  requisicao.ip = ip;
  a = await empresa();
  b = await empresa();
}, 60_000);

describe("isolamento", () => {
  it("a ata de uma empresa não existe para a outra", async () => {
    const [deUmDeB] = [b.ator.membroId];
    const id = await publicada(a, {
      titulo: "Só de A",
      deliberacoes: [
        { texto: "Comprar", responsavelId: a.ator.membroId, prazo: HOJE },
      ],
    });
    const rascunho = await criar(a);
    const deliberacaoId = (await ficha(a.ator, id))?.deliberacoes[0].id ?? "";
    expect(deliberacaoId).toBeTruthy();
    for (const alvo of [id, rascunho]) {
      expect(await ficha(b.ator, alvo)).toBeNull();
      expect(await consulta.textoDaVersao(b.ator, alvo, 1)).toBeNull();
      for (const fn of gravacoes(b, b.ator, alvo)) {
        expect(await recusa(fn)).toBe(SUMIU);
      }
    }
    expect((await consulta.listarAtas(b.ator)).total).toBe(0);
    expect((await consulta.atasParaAssinar(b.ator)).total).toBe(0);
    expect(
      await recusa(() =>
        op.concluirDeliberacao(
          b.ator,
          { id: deliberacaoId, concluida: true },
          ip,
        ),
      ),
    ).toBe("Deliberação não encontrada.");
    // Lugar e pessoa de outra empresa não servem, e a recusa é a de um id
    // que não existe.
    expect(await recusa(() => criar(b, { edificacaoId: a.p1 }))).toBe(
      await recusa(() => criar(b, { edificacaoId: randomUUID() })),
    );
    const deFora = await recusa(() => criar(a, { participantes: [deUmDeB] }));
    expect(deFora).toMatch("não pode entrar na lista");
    expect(
      await recusa(() => criar(a, { participantes: [randomUUID()] })),
    ).toBe(deFora);
    await em(b.ator, async (tx) => {
      expect(await tx.select().from(ata)).toEqual([]);
      expect(await tx.select().from(ataVersao)).toEqual([]);
      expect(await tx.select().from(ataParticipante)).toEqual([]);
      expect(await tx.select().from(ataDeliberacao)).toEqual([]);
    });
  });

  it("o banco recusa ligação com registro de outra empresa", async () => {
    const id = await publicada(a);
    const organizacaoId = a.ator.organizacaoId;
    const casos = [
      [
        "ata_participante_membro_fk",
        (tx) =>
          tx
            .insert(ataParticipante)
            .values({ organizacaoId, ataId: id, membroId: b.ator.membroId }),
      ],
      [
        "ata_deliberacao_responsavel_fk",
        (tx) =>
          tx.insert(ataDeliberacao).values({
            organizacaoId,
            ataId: id,
            ordem: 1,
            texto: "x",
            responsavelId: b.ator.membroId,
            prazo: HOJE,
          }),
      ],
      [
        "ata_edificacao_fk",
        (tx) =>
          tx
            .update(ata)
            .set({ unidadeId: a.matriz, edificacaoId: b.p1 })
            .where(eq(ata.id, id)),
      ],
      // Só assina quem está na lista, e só um texto que existe.
      [
        "ata_assinatura_participante_fk",
        (tx) =>
          tx.insert(ataAssinatura).values({
            organizacaoId,
            ataId: id,
            membroId: b.ator.membroId,
            nome: "De fora",
            versaoDoTexto: 1,
          }),
      ],
      [
        "ata_assinatura_versao_fk",
        (tx) =>
          tx.insert(ataAssinatura).values({
            organizacaoId,
            ataId: id,
            membroId: a.ator.membroId,
            nome: "Sem texto",
            versaoDoTexto: 7,
          }),
      ],
    ] as [string, Parameters<typeof comContexto>[1]][];
    for (const [constraint, fn] of casos) {
      await expect(em(a.ator, fn)).rejects.toMatchObject({
        code: "23503",
        constraint,
      });
    }
    // Com a empresa de outro na linha, a regra de isolamento recusa.
    await expect(
      em(a.ator, (tx) =>
        tx.insert(ataParticipante).values({
          organizacaoId: b.ator.organizacaoId,
          ataId: id,
          membroId: b.ator.membroId,
        }),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("o banco não deixa desfazer o que foi publicado e assinado", async () => {
    const e = await empresa();
    const id = await publicada(e, {
      deliberacoes: [
        { texto: "Comprar", responsavelId: e.ator.membroId, prazo: HOJE },
      ],
    });
    await op.assinarAta(e.ator, { id, versaoDoTexto: 1 }, ip);
    for (const fn of [
      () => em(e.ator, (tx) => tx.delete(ataAssinatura)),
      () => em(e.ator, (tx) => tx.delete(ataVersao)),
      () =>
        em(e.ator, (tx) =>
          tx.execute(sql`update ata_assinatura set assinado_em = now()`),
        ),
      () =>
        em(e.ator, (tx) => tx.execute(sql`update ata_versao set texto = 'x'`)),
      // Quem assinou não sai da lista.
      () => em(e.ator, (tx) => tx.delete(ataParticipante)),
      () => em(e.ator, (tx) => tx.execute(sql`truncate ata cascade`)),
    ]) {
      await expect(fn()).rejects.toThrow();
    }
    // Apagar ata e deliberação publicadas não dá erro: não apaga nada.
    await em(e.ator, (tx) => tx.delete(ata));
    await em(e.ator, (tx) => tx.delete(ataDeliberacao));
    const depois = await ficha(e.ator, id);
    expect([depois?.numero, depois?.deliberacoes.length]).toEqual([1, 1]);
    // E recusa o que passa do tamanho ou não combina com a situação.
    for (const muda of [
      { titulo: "a".repeat(121) },
      { texto: "a".repeat(20_001) },
      { numero: null },
      { situacao: "rascunho" as const },
      { versaoDoTexto: 0 },
    ]) {
      await expect(
        em(e.ator, (tx) => tx.update(ata).set(muda).where(eq(ata.id, id))),
      ).rejects.toMatchObject({ code: "23514" });
    }
    await expect(
      em(e.ator, (tx) =>
        tx.update(ataDeliberacao).set({ texto: "a".repeat(1_001) }),
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });
});

describe("alcance", () => {
  it("rascunho só para quem cuida; publicada para quem participa, responde ou vê o lugar", async () => {
    const e = await empresa();
    const participante = await pessoa(e, [], e.matriz, e.p1);
    const responsavel = await pessoa(e, [], e.filial);
    const veOP1 = await pessoa(e, ["brigada.ver"], e.matriz, e.p1);
    const veOP2 = await pessoa(e, ["brigada.ver"], e.matriz, e.p2);
    const cuidaDoP2 = await pessoa(e, ["brigada.atas"], e.matriz, e.p2);
    const deFora = await pessoa(e, [], e.matriz, e.p1);
    const id = await criar(e, {
      edificacaoId: e.p1,
      participantes: [participante.membroId],
      deliberacoes: [
        { texto: "Comprar", responsavelId: responsavel.membroId, prazo: HOJE },
      ],
    });
    const todos = [participante, responsavel, veOP1, veOP2, cuidaDoP2, deFora];
    const quemVe = async () => {
      const vistos: number[] = [];
      for (const [i, p] of todos.entries()) {
        const naFicha = (await ficha(p, id)) !== null;
        const naLista = (await consulta.listarAtas(p)).itens.some(
          (x) => x.id === id,
        );
        expect(naLista).toBe(naFicha);
        expect((await consulta.textoDaVersao(p, id, 1)) !== null).toBe(
          naFicha && (await ficha(e.ator, id))?.situacao !== "rascunho",
        );
        if (naFicha) vistos.push(i);
      }
      return vistos;
    };
    expect(await quemVe()).toEqual([]);
    // No rascunho, quem não cuida recebe o mesmo de um id que não existe.
    for (const p of todos) {
      for (const fn of gravacoes(e, p, id))
        expect(await recusa(fn)).toBe(SUMIU);
    }
    expect(await consulta.temAtasParaVer(participante)).toBe(false);
    await op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
    expect(await quemVe()).toEqual([0, 1, 2]);
    expect(await consulta.temAtasParaVer(participante)).toBe(true);
    expect(await consulta.temAtasParaVer(responsavel)).toBe(true);
    expect(await consulta.temAtasParaVer(deFora)).toBe(false);
    for (const p of [veOP2, cuidaDoP2, deFora]) {
      for (const fn of gravacoes(e, p, id, 2)) {
        expect(await recusa(fn)).toBe(SUMIU);
      }
    }
    await op.cancelarAta(e.ator, { id }, ip);
    expect(await quemVe()).toEqual([0, 1, 2]);
  });

  it("criar, editar, publicar, retificar, cancelar e excluir pedem brigada.atas no lugar", async () => {
    const e = await empresa();
    const leitor = await pessoa(e, ["brigada.ver"], e.matriz);
    const doP1 = await pessoa(
      e,
      ["brigada.atas", "brigada.ver"],
      e.matriz,
      e.p1,
    );
    const daMatriz = await criar(e, {
      unidadeId: e.matriz,
      participantes: [leitor.membroId, doP1.membroId],
    });
    for (const fn of [
      () => criar(e, { unidadeId: e.matriz }, leitor),
      () => criar(e, {}, doP1),
      () => criar(e, { edificacaoId: e.p2 }, doP1),
    ]) {
      expect(await recusa(fn)).toMatch("permissão");
    }
    expect(await consulta.opcoesDaAta(leitor)).toBeNull();
    const opcoes = await consulta.opcoesDaAta(doP1);
    expect([
      opcoes?.empresaInteira,
      opcoes?.unidades,
      opcoes?.edificacoes.map((p) => p.id),
    ]).toEqual([false, [], [e.p1]]);
    await op.publicarAta(e.ator, { id: daMatriz, versao: 1 }, ip, HOJE);
    // Participam e veem, mas não cuidam da unidade: tudo menos assinar.
    for (const quem of [leitor, doP1]) {
      const fns = gravacoes(e, quem, daMatriz, 2);
      for (const fn of fns.slice(0, -1)) {
        expect(await recusa(fn)).toMatch("permissão");
      }
      expect((await ficha(quem, daMatriz))?.pode).toEqual({
        editar: false,
        excluir: false,
        publicar: false,
        retificar: false,
        mudarParticipantes: false,
        cancelar: false,
        assinar: true,
        verAssinaturas: false,
      });
    }
    // Quem cuida de um prédio cria nele, e não leva a ata para outro lugar.
    const dele = await criar(e, { edificacaoId: e.p1 }, doP1);
    for (const lugar of [{ unidadeId: e.matriz }, { edificacaoId: e.p2 }, {}]) {
      expect(
        await recusa(() =>
          op.editarAta(
            doP1,
            { ...pedido(e), ...lugar, id: dele, versao: 1 },
            ip,
          ),
        ),
      ).toMatch("permissão");
    }
    expect((await linhas(e, dele)).ata.versao).toBe(1);
  });

  it("quem perdeu o cargo ou foi suspenso enquanto esperava não grava", async () => {
    const e = await empresa();
    const chefe = await pessoa(e, ["brigada.atas"]);
    const id = await criar(e, { participantes: [chefe.membroId] });
    await em(e.ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, chefe.membroId)),
    );
    // Com o ator de antes: ainda diz que cuida, mas a fila o relê.
    for (const fn of [
      () => criar(e, {}, chefe),
      ...gravacoes(e, chefe, id).slice(0, -1),
    ]) {
      expect(await recusa(fn)).toMatch(/permissão|não encontrada/);
    }
    expect((await linhas(e, id)).ata).toMatchObject({
      situacao: "rascunho",
      versao: 1,
    });
    await op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
    await suspenderPessoa(e.ator, chefe.membroId, ip);
    expect(
      await recusa(() => op.assinarAta(chefe, { id, versaoDoTexto: 1 }, ip)),
    ).toMatch("permissão");
    expect((await linhas(e, id)).assinaturas).toEqual([]);
  });
});

describe("assinatura", () => {
  it("só falta a assinatura em ata publicada, e de quem está na lista", async () => {
    const e = await empresa();
    const leitor = await pessoa(e, ["brigada.ver"]);
    const id = await criar(e, { participantes: [e.ator.membroId] });
    const falta = async (quem: Ator) =>
      (await consulta.listarAtas(quem)).itens.map(
        (i) => i.faltaMinhaAssinatura,
      );
    expect(await falta(e.ator)).toEqual([false]);
    await op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
    expect(await falta(e.ator)).toEqual([true]);
    expect(await falta(leitor)).toEqual([false]);
    await op.cancelarAta(e.ator, { id }, ip);
    expect(await falta(e.ator)).toEqual([false]);
  });

  it("uma vez por pessoa, só de quem está na lista, só de ata publicada", async () => {
    const e = await empresa();
    const participante = await pessoa(e, [], e.matriz);
    const leitor = await pessoa(e, ["brigada.ver"]);
    const id = await criar(e, {
      participantes: [e.ator.membroId, participante.membroId],
    });
    // Quem cuida está na lista e vê o rascunho, mas rascunho não se assina.
    expect(
      await recusa(() => op.assinarAta(e.ator, { id, versaoDoTexto: 0 }, ip)),
    ).toBe("A ata ainda não foi publicada.");
    await op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
    expect(await consulta.atasParaAssinar(participante)).toMatchObject({
      total: 1,
      pendentes: [{ id, numero: 1, titulo: "Reunião ordinária", data: DIA }],
    });
    // Vê a ata, mas não está na lista.
    expect(
      await recusa(() => op.assinarAta(leitor, { id, versaoDoTexto: 1 }, ip)),
    ).toBe("Você não está na lista desta ata.");
    expect((await consulta.atasParaAssinar(leitor)).total).toBe(0);
    for (const versaoDoTexto of [0, 2, Number.NaN]) {
      expect(
        await recusa(() =>
          op.assinarAta(participante, { id, versaoDoTexto }, ip),
        ),
      ).toMatch("Leia de novo antes de assinar");
    }
    await op.assinarAta(participante, { id, versaoDoTexto: 1 }, ip);
    await Promise.all([
      op.assinarAta(participante, { id, versaoDoTexto: 1 }, ip),
      op.assinarAta(participante, { id, versaoDoTexto: 1 }, ip),
    ]);
    const l = await linhas(e, id);
    expect(l.assinaturas).toMatchObject([
      { membroId: participante.membroId, versaoDoTexto: 1 },
    ]);
    expect(l.registros.filter((r) => r === "ata.assinada")).toHaveLength(1);
    expect((await consulta.atasParaAssinar(participante)).total).toBe(0);
    expect((await ficha(participante, id))?.pode.assinar).toBe(false);
    // Cancelada fica com a assinatura e não recebe outra.
    await op.cancelarAta(e.ator, { id }, ip);
    await op.cancelarAta(e.ator, { id }, ip);
    expect(
      await recusa(() => op.assinarAta(e.ator, { id, versaoDoTexto: 1 }, ip)),
    ).toBe("Esta ata foi cancelada.");
    const cancelada = await ficha(e.ator, id);
    expect([
      cancelada?.situacao,
      cancelada?.numero,
      cancelada?.assinaturas,
      cancelada?.pode.assinar,
    ]).toEqual(["cancelada", 1, 1, false]);
    expect((await consulta.atasParaAssinar(e.ator)).total).toBe(0);
    expect((await linhas(e, id)).assinaturas).toHaveLength(1);
  });

  it("quem assinou, só quem cuida vê; nome, só de quem a pessoa já vê", async () => {
    const e = await empresa();
    const daSede = await pessoa(e, [], e.matriz, e.p1);
    const daFilial = await pessoa(e, [], e.filial);
    const veASede = await pessoa(e, ["brigada.ver"], e.matriz, e.p1);
    // Cuida das atas da empresa, mas não vê ninguém em Pessoas.
    const soCuida = await pessoa(e, ["brigada.atas"]);
    const id = await publicada(e, {
      participantes: [daSede.membroId, daFilial.membroId, veASede.membroId],
      deliberacoes: [
        { texto: "Comprar", responsavelId: daFilial.membroId, prazo: HOJE },
      ],
    });
    await op.assinarAta(daSede, { id, versaoDoTexto: 1 }, ip);
    const resumo = async (quem: Ator) => {
      const f = await ficha(quem, id);
      return {
        nomes: f?.participantes.map((p) => p.membroId).sort(),
        outros: f?.outros,
        assinaturas: f?.assinaturas,
        assinaram: f?.participantes.filter((p) => p.assinou).length,
        responsavel: f?.deliberacoes[0].responsavel !== null,
        responsavelId: f?.deliberacoes[0].responsavelId !== null,
      };
    };
    const tres = [daSede, daFilial, veASede].map((p) => p.membroId).sort();
    expect(await resumo(e.ator)).toEqual({
      nomes: tres,
      outros: 0,
      assinaturas: 1,
      assinaram: 1,
      responsavel: true,
      responsavelId: true,
    });
    // Vê os da sede; a assinatura do colega, não.
    expect(await resumo(veASede)).toEqual({
      nomes: [daSede.membroId, veASede.membroId].sort(),
      outros: 1,
      assinaturas: null,
      assinaram: 0,
      responsavel: false,
      responsavelId: false,
    });
    // Sem brigada.ver: só a própria linha, com a própria assinatura.
    expect(await resumo(daSede)).toEqual({
      nomes: [daSede.membroId],
      outros: 2,
      assinaturas: null,
      assinaram: 1,
      responsavel: false,
      responsavelId: false,
    });
    // Cuida sem ver ninguém: conta, sem nome e sem o id do responsável.
    expect(await resumo(soCuida)).toEqual({
      nomes: [],
      outros: 3,
      assinaturas: 1,
      assinaram: 0,
      responsavel: false,
      responsavelId: false,
    });
    const lista = async (quem: Ator) => {
      const [i] = (await consulta.listarAtas(quem)).itens;
      return [i.participantes, i.assinaturas, i.faltaMinhaAssinatura];
    };
    expect(await lista(e.ator)).toEqual([3, 1, false]);
    expect(await lista(daFilial)).toEqual([null, null, true]);
    expect(await lista(daSede)).toEqual([null, null, false]);
  });
});

describe("retificação", () => {
  it("texto novo em versão nova; o assinado fica como era e pede nova assinatura", async () => {
    const e = await empresa();
    const p = await pessoa(e, []);
    const id = await publicada(e, { participantes: [p.membroId] });
    await op.assinarAta(p, { id, versaoDoTexto: 1 }, ip);
    const retificar = (versao: number, texto: string, titulo = "Reunião") =>
      op.retificarAta(e.ator, { id, versao, titulo, texto }, ip);
    // Igual ao publicado: não há o que assinar de novo.
    expect(
      await recusa(() => retificar(2, `${TEXTO}\r\n  `, "Reunião ordinária")),
    ).toBe("O texto está igual ao publicado.");
    expect(await retificar(2, "Ficou decidido manter a data.")).toEqual({
      versaoDoTexto: 2,
    });
    expect(await recusa(() => retificar(2, "Outra"))).toMatch("antes de você");
    const dele = await ficha(p, id);
    expect([
      dele?.texto,
      dele?.versaoDoTexto,
      dele?.minhaAssinatura,
      dele?.pode.assinar,
      dele?.versoes.map((v) => v.versao),
    ]).toEqual(["Ficou decidido manter a data.", 2, "anterior", true, [1, 2]]);
    const dela = await ficha(e.ator, id);
    expect([dela?.assinaturas, dela?.participantes[0].assinou]).toEqual([
      0,
      "anterior",
    ]);
    expect((await consulta.atasParaAssinar(p)).total).toBe(1);
    expect((await consulta.listarAtas(p)).itens[0].faltaMinhaAssinatura).toBe(
      true,
    );
    // O que ele assinou continua lá, palavra por palavra.
    expect(await consulta.textoDaVersao(p, id, 1)).toMatchObject({
      titulo: "Reunião ordinária",
      texto: TEXTO,
    });
    expect(await consulta.textoDaVersao(p, id, 3)).toBeNull();
    // A tela ainda mostrava a versão anterior: não vale.
    expect(
      await recusa(() => op.assinarAta(p, { id, versaoDoTexto: 1 }, ip)),
    ).toMatch("Leia de novo antes de assinar");
    await op.assinarAta(p, { id, versaoDoTexto: 2 }, ip);
    const l = await linhas(e, id);
    expect(l.assinaturas.map((s) => s.versaoDoTexto).sort()).toEqual([1, 2]);
    expect(l.versoes.map((v) => v.texto)).toEqual([
      TEXTO,
      "Ficou decidido manter a data.",
    ]);
    expect((await ficha(p, id))?.minhaAssinatura).toBe("atual");
    expect((await consulta.atasParaAssinar(p)).total).toBe(0);
  });

  it("rascunho se edita, publicada se retifica, cancelada nem um nem outro", async () => {
    const e = await empresa();
    const id = await criar(e);
    const retificar = (versao: number) =>
      op.retificarAta(
        e.ator,
        { id, versao, titulo: "Nova", texto: "Novo" },
        ip,
      );
    const editar = (versao: number) =>
      op.editarAta(e.ator, { ...pedido(e), texto: "Novo", id, versao }, ip);
    expect(await recusa(() => retificar(1))).toMatch("ainda é um rascunho");
    await editar(1);
    await op.publicarAta(e.ator, { id, versao: 2 }, ip, HOJE);
    expect(await recusa(() => editar(3))).toMatch(
      "só muda com uma retificação",
    );
    expect(await recusa(() => op.excluirAta(e.ator, { id }, ip))).toMatch(
      "só pode ser cancelada",
    );
    await op.cancelarAta(e.ator, { id }, ip);
    for (const fn of [
      () => retificar(4),
      () => editar(4),
      () => op.excluirAta(e.ator, { id }, ip),
      () => op.publicarAta(e.ator, { id, versao: 4 }, ip, HOJE),
      () => op.mudarParticipantes(e.ator, { id, entram: [], saem: [] }, ip),
    ]) {
      expect(await recusa(fn)).toBe("Esta ata foi cancelada.");
    }
    expect((await linhas(e, id)).versoes.map((v) => v.texto)).toEqual(["Novo"]);
  });

  it("20 retificações por ata", async () => {
    const e = await empresa();
    const id = await publicada(e);
    const org = e.ator.organizacaoId;
    await em(e.ator, async (tx) => {
      await tx.execute(sql`insert into ata_versao
        (organizacao_id, ata_id, versao, titulo, texto, criado_por, criado_em)
        select ${org}, ${id}, n, 't', 'x', 'outra pessoa', now() - interval '2 days'
          from generate_series(2, 20) n`);
      await tx.update(ata).set({ versaoDoTexto: 20 }).where(eq(ata.id, id));
    });
    const retificar = (versao: number) =>
      op.retificarAta(
        e.ator,
        { id, versao, titulo: "Nova", texto: `Texto ${versao}` },
        ip,
      );
    expect(await retificar(2)).toEqual({ versaoDoTexto: 21 });
    expect(await recusa(() => retificar(3))).toMatch("retificada 20 vezes");
    expect((await ficha(e.ator, id))?.pode.retificar).toBe(false);
    // A saída: cancelar e fazer outra.
    await op.cancelarAta(e.ator, { id }, ip);
    await publicada(e);
  });
});

describe("número", () => {
  it("sai na publicação, em sequência, sem buraco", async () => {
    const e = await empresa();
    const um = await criar(e);
    const dois = await criar(e);
    const tres = await criar(e);
    const publicar = (id: string) =>
      op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
    expect((await ficha(e.ator, um))?.numero).toBeNull();
    expect(await publicar(dois)).toEqual({ numero: 1 });
    // Repetir não gasta outro número.
    expect(await publicar(dois)).toEqual({ numero: 1 });
    await op.excluirAta(e.ator, { id: um }, ip);
    expect(await ficha(e.ator, um)).toBeNull();
    expect(await recusa(() => op.excluirAta(e.ator, { id: um }, ip))).toBe(
      SUMIU,
    );
    await op.cancelarAta(e.ator, { id: dois }, ip);
    expect(await publicar(tres)).toEqual({ numero: 2 });
    // Publicando juntas, cada uma pega o seu.
    const juntas = await Promise.all(Array.from({ length: 6 }, () => criar(e)));
    const numeros = await Promise.all(juntas.map(publicar));
    expect(numeros.map((n) => n.numero).sort()).toEqual([3, 4, 5, 6, 7, 8]);
    expect(
      (await em(e.ator, (tx) => tx.select().from(auditoria)))
        .filter((r) => r.acao === "ata.excluida")
        .map((r) => r.alvoId),
    ).toEqual([um]);
  });

  it("só de reunião que já aconteceu, com alguém na lista", async () => {
    const e = await empresa();
    const amanha = await criar(e, { data: "2026-12-25" });
    const vazia = await criar(e, { participantes: [] });
    expect(
      await recusa(() =>
        op.publicarAta(e.ator, { id: amanha, versao: 1 }, ip, HOJE),
      ),
    ).toMatch("ainda não aconteceu");
    expect(
      await recusa(() =>
        op.publicarAta(e.ator, { id: vazia, versao: 1 }, ip, HOJE),
      ),
    ).toMatch("ao menos um participante");
    for (const id of [amanha, vazia]) {
      expect((await ficha(e.ator, id))?.pode.publicar).toBe(false);
    }
    await op.publicarAta(e.ator, { id: amanha, versao: 1 }, ip, "2026-12-25");
  });
});

describe("corridas", () => {
  it("publicar e editar juntos: publica-se o que quem publicou leu, ou nada", async () => {
    const e = await empresa();
    for (let i = 0; i < 6; i++) {
      const id = await criar(e);
      const pedidos = [
        () => op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE),
        () =>
          op.editarAta(
            e.ator,
            { ...pedido(e), texto: "Editado na última hora", id, versao: 1 },
            ip,
          ),
      ];
      if (i % 2) pedidos.reverse();
      const feitos = await Promise.allSettled(pedidos.map((fn) => fn()));
      expect(feitos.filter((f) => f.status === "fulfilled")).toHaveLength(1);
      const l = await linhas(e, id);
      if (l.ata.situacao === "publicada") {
        expect([l.ata.texto, l.versoes.map((v) => v.texto)]).toEqual([
          TEXTO,
          [TEXTO],
        ]);
      } else {
        expect([l.ata.texto, l.versoes]).toEqual([
          "Editado na última hora",
          [],
        ]);
      }
    }
  });

  it("dois assinando juntos, e a mesma pessoa duas vezes", async () => {
    const e = await empresa();
    const p1 = await pessoa(e, []);
    const p2 = await pessoa(e, []);
    const id = await publicada(e, {
      participantes: [p1.membroId, p2.membroId],
    });
    await Promise.all(
      [p1, p2, p1, p2, p1].map((p) =>
        op.assinarAta(p, { id, versaoDoTexto: 1 }, ip),
      ),
    );
    const l = await linhas(e, id);
    expect(l.assinaturas.map((s) => s.membroId).sort()).toEqual(
      [p1.membroId, p2.membroId].sort(),
    );
    expect(l.registros.filter((r) => r === "ata.assinada")).toHaveLength(2);
    expect((await ficha(e.ator, id))?.assinaturas).toBe(2);
  });

  it("retificar e assinar juntos: ninguém assina o texto que não leu", async () => {
    const e = await empresa();
    const p = await pessoa(e, []);
    for (let i = 0; i < 6; i++) {
      const id = await publicada(e, { participantes: [p.membroId] });
      const pedidos = [
        () =>
          op.retificarAta(
            e.ator,
            { id, versao: 2, titulo: "Nova", texto: "Novo" },
            ip,
          ),
        () => op.assinarAta(p, { id, versaoDoTexto: 1 }, ip),
      ];
      if (i % 2) pedidos.reverse();
      await Promise.allSettled(pedidos.map((fn) => fn()));
      const l = await linhas(e, id);
      expect(l.ata.versaoDoTexto).toBe(2);
      // Ou assinou a 1 antes, ou foi recusado: a 2 ele não assinou.
      expect(l.assinaturas.every((s) => s.versaoDoTexto === 1)).toBe(true);
      expect((await ficha(p, id))?.minhaAssinatura).not.toBe("atual");
    }
  });
});

describe("participantes e deliberações", () => {
  it("editar o rascunho não tira quem a pessoa não vê", async () => {
    const e = await empresa();
    const daFilial = await pessoa(e, [], e.filial);
    const daSede = await pessoa(e, [], e.matriz, e.p1);
    const outroDaSede = await pessoa(e, [], e.matriz, e.p1);
    const cuida = await pessoa(
      e,
      ["brigada.atas", "brigada.ver"],
      e.matriz,
      e.p1,
    );
    const id = await criar(e, {
      edificacaoId: e.p1,
      participantes: [daFilial.membroId, daSede.membroId],
    });
    const f = await ficha(cuida, id);
    expect([f?.participantes.map((p) => p.membroId), f?.outros]).toEqual([
      [daSede.membroId],
      1,
    ]);
    // Quem ele não vê não entra pela mão dele, nem como responsável.
    for (const muda of [
      { participantes: [daFilial.membroId] },
      {
        deliberacoes: [
          { texto: "x", responsavelId: daFilial.membroId, prazo: HOJE },
        ],
      },
    ]) {
      expect(
        await recusa(() => criar(e, { edificacaoId: e.p1, ...muda }, cuida)),
      ).toMatch(/não pode/);
    }
    // A tela manda a lista inteira que recebeu: troca um da sede pelo outro.
    await op.editarAta(
      cuida,
      {
        ...pedido(e, { edificacaoId: e.p1 }),
        participantes: [outroDaSede.membroId],
        id,
        versao: 1,
      },
      ip,
    );
    expect((await linhas(e, id)).participantes.sort()).toEqual(
      [daFilial.membroId, outroDaSede.membroId].sort(),
    );
  });

  it("depois de publicada entra gente nova, e quem assinou não sai", async () => {
    const e = await empresa();
    const assinou = await pessoa(e, []);
    const naoAssinou = await pessoa(e, []);
    const novo = await pessoa(e, []);
    const suspenso = await pessoa(e, []);
    await suspenderPessoa(e.ator, suspenso.membroId, ip);
    const rascunho = await criar(e);
    const mudar = (id: string, entram: string[], saem: string[]) =>
      op.mudarParticipantes(e.ator, { id, entram, saem }, ip);
    expect(await recusa(() => mudar(rascunho, [novo.membroId], []))).toMatch(
      "ainda é um rascunho",
    );
    const id = await publicada(e, {
      participantes: [assinou.membroId, naoAssinou.membroId],
    });
    await op.assinarAta(assinou, { id, versaoDoTexto: 1 }, ip);
    expect(
      await recusa(() => mudar(id, [novo.membroId], [assinou.membroId])),
    ).toBe("Quem já assinou não sai da ata.");
    for (const quem of [suspenso.membroId, b.ator.membroId, randomUUID()]) {
      expect(await recusa(() => mudar(id, [quem], []))).toMatch(
        "não pode entrar na lista",
      );
    }
    await mudar(id, [novo.membroId, assinou.membroId], [naoAssinou.membroId]);
    // Repetir o mesmo pedido não faz nada.
    await mudar(id, [novo.membroId], [naoAssinou.membroId]);
    const l = await linhas(e, id);
    expect(l.participantes.sort()).toEqual(
      [assinou.membroId, novo.membroId].sort(),
    );
    expect(l.registros.filter((r) => r === "ata.participantes")).toHaveLength(
      1,
    );
    expect((await consulta.atasParaAssinar(novo)).total).toBe(1);
    expect(await ficha(naoAssinou, id)).toBeNull();
    // O último não sai.
    await mudar(id, [], [novo.membroId]);
    const sozinha = await publicada(e, { participantes: [novo.membroId] });
    expect(await recusa(() => mudar(sozinha, [], [novo.membroId]))).toMatch(
      "ao menos um participante",
    );
  });

  it("a deliberação trava ao publicar; conclui quem cuida ou o responsável", async () => {
    const e = await empresa();
    const responsavel = await pessoa(e, []);
    const colega = await pessoa(e, []);
    const id = await criar(e, {
      participantes: [colega.membroId],
      deliberacoes: [
        {
          texto: "Comprar\u202e  lanternas",
          responsavelId: responsavel.membroId,
          prazo: "2027-01-15",
        },
        {
          texto: "Revisar a rota",
          responsavelId: colega.membroId,
          prazo: HOJE,
        },
      ],
    });
    const deliberacoes = async (quem: Ator = e.ator) =>
      (await ficha(quem, id))?.deliberacoes ?? [];
    const [d1] = await deliberacoes();
    const concluir = (quem: Ator, concluida: boolean, alvo = d1.id) =>
      op.concluirDeliberacao(quem, { id: alvo, concluida }, ip);
    expect(d1).toMatchObject({
      texto: "Comprar  lanternas",
      prazo: "2027-01-15",
      situacao: "aberta",
      possoConcluir: false,
    });
    expect(await recusa(() => concluir(e.ator, true))).toBe(
      "A ata ainda não foi publicada.",
    );
    // No rascunho o responsável nem sabe que ela existe.
    expect(await recusa(() => concluir(responsavel, true))).toBe(
      "Deliberação não encontrada.",
    );
    await op.publicarAta(e.ator, { id, versao: 1 }, ip, HOJE);
    // Os ids são os mesmos de antes de publicar.
    expect((await deliberacoes()).map((d) => d.id)[0]).toBe(d1.id);
    expect(
      (await deliberacoes(responsavel)).map((d) => d.possoConcluir),
    ).toEqual([true, false]);
    expect(await recusa(() => concluir(colega, true))).toMatch("permissão");
    for (const alvo of [randomUUID(), "torto", id]) {
      expect(await recusa(() => concluir(e.ator, true, alvo))).toBe(
        "Deliberação não encontrada.",
      );
    }
    await concluir(responsavel, true);
    await concluir(responsavel, true);
    expect((await deliberacoes())[0].situacao).toBe("concluida");
    await concluir(e.ator, false);
    expect((await deliberacoes())[0].situacao).toBe("aberta");
    expect(
      (await linhas(e, id)).registros.filter((r) =>
        r.startsWith("ata.deliberacao"),
      ),
    ).toEqual(["ata.deliberacao_concluida", "ata.deliberacao_reaberta"]);
    await op.cancelarAta(e.ator, { id }, ip);
    expect(await recusa(() => concluir(responsavel, true))).toBe(
      "Esta ata foi cancelada.",
    );
    expect((await deliberacoes(responsavel))[0].possoConcluir).toBe(false);
  });

  it("o que vem torto é recusado no campo certo", async () => {
    const e = await empresa();
    const eu = e.ator.membroId;
    const casos: [Partial<op.DadosDaAta>, string][] = [
      [{ titulo: "  " }, "Escreva o título."],
      [{ titulo: "\u200b\u200b\u200b" }, "Escreva o título."],
      [{ titulo: "a\u200b" }, "Escreva o título."],
      [{ titulo: "a".repeat(121) }, "Escreva o título."],
      [{ texto: "\u200b\u2060" }, "Escreva o texto da ata."],
      [{ texto: "oi\u0007" }, "Escreva o texto da ata."],
      [{ texto: "a".repeat(20_001) }, "O texto vai até 20.000 letras."],
      [{ data: "2026-02-30" }, "Data inválida."],
      [
        { deliberacoes: [{ texto: " ", responsavelId: eu, prazo: HOJE }] },
        "Deliberação 1: escreva o que ficou decidido.",
      ],
      [
        { deliberacoes: [{ texto: "x", responsavelId: "eu", prazo: HOJE }] },
        "Deliberação 1: escolha o responsável.",
      ],
      [
        { deliberacoes: [{ texto: "x", responsavelId: eu, prazo: "logo" }] },
        "Deliberação 1: diga o prazo.",
      ],
      [
        {
          deliberacoes: Array.from({ length: 51 }, () => ({
            texto: "x",
            responsavelId: eu,
            prazo: HOJE,
          })),
        },
        "São no máximo 50 deliberações.",
      ],
      [
        { participantes: Array.from({ length: 201 }, () => randomUUID()) },
        "São no máximo 200 pessoas.",
      ],
    ];
    for (const [muda, frase] of casos) {
      expect(await recusa(() => criar(e, muda))).toBe(frase);
    }
    const id = await criar(e, {
      titulo: "Reunião\u202e  de\n dezembro",
      texto: "linha 1\r\nlinha\u2066 2 👨\u200d🚒",
    });
    const f = await ficha(e.ator, id);
    expect([f?.titulo, f?.texto]).toEqual([
      "Reunião de dezembro",
      "linha 1\nlinha 2 👨\u200d🚒",
    ]);
  });
});

describe("repetir o envio", () => {
  it("a mesma chave não cria duas; com outro conteúdo, avisa", async () => {
    const e = await empresa();
    const p = pedido(e);
    const um = await op.criarAta(e.ator, p, ip);
    expect(await op.criarAta(e.ator, p, ip)).toEqual(um);
    expect(
      await recusa(() => op.criarAta(e.ator, { ...p, titulo: "Outra" }, ip)),
    ).toMatch("O primeiro envio já foi gravado");
    expect((await consulta.listarAtas(e.ator)).total).toBe(1);
  });
});

describe("tetos", () => {
  /** Atas já publicadas, postas direto no banco. */
  const encher = (
    e: Empresa,
    quantas: number,
    criadoPor: string,
    haQuanto: string,
    situacao: "publicada" | "rascunho" = "publicada",
  ) =>
    em(e.ator, (tx) =>
      tx.execute(sql`insert into ata
        (organizacao_id, numero, data, titulo, texto, situacao, versao_do_texto,
         criado_por, chave, envio, criado_em)
        select ${e.ator.organizacaoId},
          case when ${situacao} = 'publicada'
            then (select coalesce(max(numero), 0) from ata) + n end,
          ${DIA}::date, 'Antiga ' || n, 'texto', ${situacao},
          case when ${situacao} = 'publicada' then 1 else 0 end,
          ${criadoPor}, gen_random_uuid(), 'x', now() - ${haQuanto}::interval
          from generate_series(1, ${quantas}) n`),
    );
  const envelhecer = (e: Empresa, quanto: string) =>
    em(e.ator, (tx) =>
      tx.execute(
        sql`update ata set criado_em = criado_em - ${quanto}::interval`,
      ),
    );

  it("o reenvio da última não é uma a mais, e editar continua", async () => {
    const e = await empresa();
    const p = pedido(e);
    const { id } = await op.criarAta(e.ator, p, ip);
    expect(await op.criarAta(e.ator, p, ip)).toEqual({ id });
    await op.editarAta(e.ator, { ...p, id, versao: 1 }, ip);
    expect(
      await em(e.ator, (tx) =>
        tx.$count(auditoria, eq(auditoria.acao, "ata.criada")),
      ),
    ).toBe(1);
  });

  it("rascunhos por pessoa e na empresa: reabre publicando ou excluindo", async () => {
    const e = await empresa();
    const outra = await pessoa(e, ["brigada.atas"]);
    await encher(e, 19, e.ator.usuarioId, "3 days", "rascunho");
    const id = await criar(e);
    expect(await recusa(() => criar(e))).toMatch("Você já tem 20 rascunhos");
    await criar(e, { participantes: [] }, outra);
    await op.excluirAta(e.ator, { id }, ip);
    const outro = await criar(e);
    await op.publicarAta(e.ator, { id: outro, versao: 1 }, ip, HOJE);
    await criar(e);
    await encher(e, 179, "mais gente", "3 days", "rascunho");
    expect(await recusa(() => criar(e, { participantes: [] }, outra))).toMatch(
      "200 atas em rascunho",
    );
  });

  it("por pessoa e por empresa em 12 meses: reabrem com o tempo", async () => {
    const e = await empresa();
    const outra = await pessoa(e, ["brigada.atas"], e.matriz, e.p1);
    const la = { participantes: [], unidadeId: e.matriz, edificacaoId: e.p1 };
    await encher(e, 300, e.ator.usuarioId, "3 days");
    expect(await recusa(() => criar(e))).toMatch(
      "Você já criou 300 atas nos últimos 12 meses",
    );
    await criar(e, la, outra);
    await encher(e, 299, "mais gente", "3 days");
    expect(await recusa(() => criar(e, la, outra))).toMatch(
      "A empresa já criou 600 atas nos últimos 12 meses",
    );
    await envelhecer(e, "12 months");
    await criar(e);
    await criar(e, la, outra);
  });

  it("o freio final da empresa", async () => {
    const e = await empresa();
    await encher(e, 10_000, "mais gente", "3 years");
    expect(await recusa(() => criar(e))).toMatch("chegou a 10.000 atas");
  }, 60_000);

  it("publicar e retificar por pessoa em 24 horas", async () => {
    const e = await empresa();
    const outra = await pessoa(e, ["brigada.atas"]);
    const id = await publicada(e);
    await em(e.ator, (tx) =>
      tx.execute(sql`insert into ata_versao
        (organizacao_id, ata_id, versao, titulo, texto, criado_por)
        select ${e.ator.organizacaoId}, ${id}, n, 't', 'x', ${e.ator.usuarioId}
          from generate_series(100, 158) n`),
    );
    const rascunho = await criar(e);
    for (const fn of [
      () => op.publicarAta(e.ator, { id: rascunho, versao: 1 }, ip, HOJE),
      () =>
        op.retificarAta(
          e.ator,
          { id, versao: 2, titulo: "Nova", texto: "Novo" },
          ip,
        ),
    ]) {
      expect(await recusa(fn)).toMatch("60 vezes nas últimas 24 horas");
    }
    await op.publicarAta(outra, { id: rascunho, versao: 1 }, ip, HOJE);
  });
});

describe("auditoria", () => {
  it("cada gravação deixa registro, sem título nem texto", async () => {
    const e = await empresa();
    const p = await pessoa(e, []);
    const id = await criar(e, {
      edificacaoId: e.p1,
      titulo: "Assunto reservado",
      texto: "Texto reservado",
      deliberacoes: [
        {
          texto: "Deliberação reservada",
          responsavelId: p.membroId,
          prazo: HOJE,
        },
      ],
    });
    await op.editarAta(
      e.ator,
      {
        ...pedido(e, { edificacaoId: e.p2 }),
        titulo: "Assunto reservado",
        texto: "Texto reservado",
        id,
        versao: 1,
      },
      ip,
    );
    await op.publicarAta(e.ator, { id, versao: 2 }, ip, HOJE);
    await op.assinarAta(e.ator, { id, versaoDoTexto: 1 }, ip);
    await op.retificarAta(
      e.ator,
      { id, versao: 3, titulo: "Assunto reservado", texto: "Outro reservado" },
      ip,
    );
    await op.mudarParticipantes(
      e.ator,
      { id, entram: [p.membroId], saem: [] },
      ip,
    );
    await op.cancelarAta(e.ator, { id }, ip);
    const registros = await em(e.ator, (tx) =>
      tx.select().from(auditoria).where(eq(auditoria.alvoId, id)),
    );
    expect(registros.map((r) => r.acao).sort()).toEqual([
      "ata.assinada",
      "ata.cancelada",
      "ata.criada",
      "ata.editada",
      "ata.participantes",
      "ata.publicada",
      "ata.retificada",
    ]);
    expect(JSON.stringify(registros)).not.toMatch(/reservad/i);
    expect(registros.every((r) => r.atorUsuarioId === e.ator.usuarioId)).toBe(
      true,
    );
    const lista = (await listarAuditoria(e.ator)).itens.filter((r) =>
      r.acao.startsWith("ata."),
    );
    expect(
      lista.map((r) => [r.acao, r.campos.numero, r.campos.onde, r.campos.de]),
    ).toEqual(
      expect.arrayContaining([
        ["ata.criada", undefined, "P1", undefined],
        ["ata.publicada", 1, "P2", undefined],
        ["ata.cancelada", 1, "P2", undefined],
      ]),
    );
    expect(lista.find((r) => r.acao === "ata.retificada")?.campos.versao).toBe(
      2,
    );
  });
});

describe("lista", () => {
  it("as que esperam a minha assinatura primeiro; filtros; páginas de 50", async () => {
    const e = await empresa();
    const p = await pessoa(e, []);
    const velha = await publicada(e, {
      data: "2026-01-10",
      titulo: "velha",
      participantes: [p.membroId],
    });
    const nova = await publicada(e, {
      data: "2026-12-01",
      titulo: "nova",
      participantes: [p.membroId],
    });
    await publicada(e, { titulo: "sem ele" });
    await criar(e, { titulo: "rascunho", participantes: [p.membroId] });
    await op.assinarAta(p, { id: nova, versaoDoTexto: 1 }, ip);
    const titulos = async (quem: Ator, filtros?: consulta.FiltrosDeAtas) =>
      (await consulta.listarAtas(quem, filtros)).itens.map((i) => i.titulo);
    expect(await titulos(p)).toEqual(["velha", "nova"]);
    expect(await titulos(e.ator, { meus: true })).toEqual(["sem ele"]);
    expect(await titulos(e.ator, { situacao: "rascunho" })).toEqual([
      "rascunho",
    ]);
    expect(await titulos(p, { situacao: "rascunho" })).toEqual([]);
    expect(await titulos(e.ator, { situacao: "torta" })).toHaveLength(4);
    await op.cancelarAta(e.ator, { id: velha }, ip);
    expect(await titulos(p, { situacao: "cancelada" })).toEqual(["velha"]);
    const org = e.ator.organizacaoId;
    await em(e.ator, (tx) =>
      tx.execute(sql`insert into ata
        (organizacao_id, numero, data, titulo, texto, situacao, versao_do_texto,
         criado_por, chave, envio)
        select ${org}, 100 + n, '2025-01-01'::date + n, 'Antiga ' || n, 'x',
          'publicada', 1, 'x', gen_random_uuid(), 'x'
          from generate_series(1, 60) n`),
    );
    const um = await consulta.listarAtas(e.ator);
    const dois = await consulta.listarAtas(e.ator, { pagina: 1 });
    expect([um.total, um.itens.length, um.temMais]).toEqual([64, 50, true]);
    expect([dois.itens.length, dois.temMais]).toEqual([14, false]);
    expect(
      (await consulta.listarAtas(e.ator, { pagina: 9 })).itens,
    ).toHaveLength(0);
  });
});

describe("depois da revisão de segurança", () => {
  const envelhecerAuditoria = (e: Empresa, quanto: string) =>
    comoDono(
      "update auditoria set criado_em = criado_em - $2::interval where organizacao_id = $1",
      [e.ator.organizacaoId, quanto],
    );
  /** Como a liberação de CPF: apaga a conta, e o membro vai junto. */
  const apagarConta = async (quem: Ator) => {
    await comoDono("delete from session where user_id = $1", [quem.usuarioId]);
    await comoDono('delete from "user" where id = $1', [quem.usuarioId]);
  };

  it("criar e excluir rascunho em laço não devolve a vaga do dia", async () => {
    const e = await empresa();
    const outra = await pessoa(e, ["brigada.atas"]);
    for (let i = 0; i < 30; i++) {
      await op.excluirAta(e.ator, { id: await criar(e) }, ip);
    }
    expect(await recusa(() => criar(e))).toMatch(
      "30 atas nas últimas 24 horas",
    );
    expect((await consulta.listarAtas(e.ator)).total).toBe(0);
    // A recusa não grava: a auditoria parou nas 30 criações.
    expect(
      await em(e.ator, (tx) =>
        tx.$count(auditoria, eq(auditoria.acao, "ata.criada")),
      ),
    ).toBe(30);
    // É de cada pessoa, e amanhã reabre.
    await criar(e, { participantes: [] }, outra);
    await envelhecerAuditoria(e, "25 hours");
    await criar(e);
  }, 60_000);

  it("quem cuida de um prédio para nas 600; quem cuida de tudo tem mais 200", async () => {
    const e = await empresa();
    const doPredio = await pessoa(e, ["brigada.atas"], e.matriz, e.p1);
    const deTudo = await pessoa(e, ["brigada.atas"]);
    const noPredio = {
      participantes: [],
      unidadeId: e.matriz,
      edificacaoId: e.p1,
    };
    await em(e.ator, (tx) =>
      tx.execute(sql`insert into ata
        (organizacao_id, numero, data, titulo, texto, situacao, versao_do_texto,
         criado_por, chave, envio, criado_em)
        select ${e.ator.organizacaoId}, n, ${DIA}::date, 'Antiga ' || n, 'texto',
          'publicada', 1, 'mais gente', gen_random_uuid(), 'x',
          now() - interval '3 days'
          from generate_series(1, 600) n`),
    );
    expect(await recusa(() => criar(e, noPredio, doPredio))).toBe(
      "A empresa já criou 600 atas nos últimos 12 meses. Quem cuida das atas da empresa inteira ainda pode criar.",
    );
    // A folga é de quem cuida de tudo, mesmo criando a ata de um prédio.
    await criar(e, noPredio, deTudo);
    await em(e.ator, (tx) =>
      tx.execute(sql`insert into ata
        (organizacao_id, numero, data, titulo, texto, situacao, versao_do_texto,
         criado_por, chave, envio, criado_em)
        select ${e.ator.organizacaoId}, 1000 + n, ${DIA}::date, 'Folga ' || n,
          'texto', 'publicada', 1, 'mais gente', gen_random_uuid(), 'x',
          now() - interval '3 days'
          from generate_series(1, 199) n`),
    );
    expect(await recusa(() => criar(e, { participantes: [] }, deTudo))).toMatch(
      "A empresa já criou 800 atas nos últimos 12 meses. Edite",
    );
  });

  it("o rascunho se edita até 200 vezes", async () => {
    const e = await empresa();
    const id = await criar(e);
    const editar = (versao: number) =>
      op.editarAta(e.ator, { ...pedido(e), id, versao }, ip);
    await editar(1);
    // Como se já tivesse sido editado 199 vezes.
    await em(e.ator, (tx) =>
      tx.update(ata).set({ versao: 200 }).where(eq(ata.id, id)),
    );
    await editar(200);
    expect(await recusa(() => editar(201))).toBe(
      "Este rascunho já foi editado 200 vezes. Publique ou comece outro.",
    );
    // Publicar continua.
    await op.publicarAta(e.ator, { id, versao: 201 }, ip, HOJE);
  });

  it("prédio aberto de unidade arquivada não entra como lugar novo", async () => {
    const e = await empresa();
    const { id: velha } = await criarUnidade(e.ator, "Velha", ip);
    const { id: galpao } = await criarEdificacao(
      e.ator,
      { unidadeId: velha, nome: "Galpão", pavimentos: ["Térreo"] },
      ip,
    );
    const la = { unidadeId: velha, edificacaoId: galpao };
    const antes = await criar(e, la);
    await arquivarUnidade(e.ator, velha, true, ip);
    for (const lugar of [la, { unidadeId: velha, edificacaoId: null }]) {
      expect(await recusa(() => criar(e, lugar))).toBe(
        "Este lugar não existe.",
      );
    }
    const daMatriz = await criar(e);
    expect(
      await recusa(() =>
        op.editarAta(
          e.ator,
          { ...pedido(e), ...la, id: daMatriz, versao: 1 },
          ip,
        ),
      ),
    ).toBe("Este lugar não existe.");
    // A que já estava lá continua onde estava.
    await op.editarAta(
      e.ator,
      { ...pedido(e), ...la, id: antes, versao: 1 },
      ip,
    );
  });

  it("o responsável que quem edita não vê fica quem era", async () => {
    const e = await empresa();
    const daFilial = await pessoa(e, [], e.filial);
    // Cuida das atas da empresa, mas não vê ninguém em Pessoas.
    const soCuida = await pessoa(e, ["brigada.atas"]);
    const id = await criar(e, {
      deliberacoes: [
        { texto: "Comprar", responsavelId: daFilial.membroId, prazo: HOJE },
      ],
    });
    const [d] = (await ficha(soCuida, id))?.deliberacoes ?? [];
    expect([d.responsavelId, d.responsavel, d.responsavelOculto]).toEqual([
      null,
      null,
      true,
    ]);
    const editar = (versao: number, deliberacoes: op.DadosDaDeliberacao[]) =>
      op.editarAta(
        soCuida,
        { ...pedido(e), participantes: [], deliberacoes, id, versao },
        ip,
      );
    await editar(1, [
      { id: d.id, texto: "Comprar duas", responsavelId: null, prazo: HOJE },
    ]);
    const [depois] = (await ficha(e.ator, id))?.deliberacoes ?? [];
    expect([depois.texto, depois.responsavelId]).toEqual([
      "Comprar duas",
      daFilial.membroId,
    ]);
    // Sem dizer qual era, ou apontando a de outra ata, não há de quem herdar.
    const outra = await criar(e, {
      deliberacoes: [
        { texto: "Outra", responsavelId: daFilial.membroId, prazo: HOJE },
      ],
    });
    const [alheia] = (await ficha(e.ator, outra))?.deliberacoes ?? [];
    for (const torta of [
      { texto: "Nova", responsavelId: null, prazo: HOJE },
      {
        id: randomUUID(),
        texto: "x",
        responsavelId: null,
        prazo: HOJE,
      },
      { id: alheia.id, texto: "x", responsavelId: null, prazo: HOJE },
    ]) {
      expect(await recusa(() => editar(2, [torta]))).toBe(
        "Deliberação 1: escolha o responsável.",
      );
    }
    // Ao criar não há de quem herdar.
    expect(
      await recusa(() =>
        criar(e, {
          deliberacoes: [
            { id: depois.id, texto: "x", responsavelId: null, prazo: HOJE },
          ],
        }),
      ),
    ).toBe("Deliberação 1: escolha o responsável.");
    // E quem ela não vê não entra como responsável novo.
    expect(
      await recusa(() =>
        editar(2, [
          { texto: "x", responsavelId: e.ator.membroId, prazo: HOJE },
        ]),
      ),
    ).toMatch("Um dos responsáveis não pode ser escolhido");
  });

  it("a assinatura fica, com o nome, depois que a conta é apagada", async () => {
    const e = await empresa();
    const vai = await pessoa(e, []);
    const fica = await pessoa(e, []);
    const id = await publicada(e, {
      participantes: [vai.membroId, fica.membroId],
      deliberacoes: [
        { texto: "Comprar", responsavelId: vai.membroId, prazo: HOJE },
      ],
    });
    await op.assinarAta(vai, { id, versaoDoTexto: 1 }, ip);
    await op.retificarAta(
      e.ator,
      { id, versao: 2, titulo: "Reunião", texto: "Outro texto" },
      ip,
    );
    await op.assinarAta(vai, { id, versaoDoTexto: 2 }, ip);
    await op.assinarAta(fica, { id, versaoDoTexto: 2 }, ip);
    const nome = (await ficha(e.ator, id))?.participantes.find(
      (p) => p.membroId === vai.membroId,
    )?.nome;
    expect(nome).toBeTruthy();
    expect((await ficha(e.ator, id))?.assinaturasSemConta).toEqual([]);

    await apagarConta(vai);
    const f = await ficha(e.ator, id);
    expect(f?.participantes.map((p) => p.membroId)).toEqual([fica.membroId]);
    expect(f?.assinaturas).toBe(2);
    expect(f?.assinaturasSemConta).toEqual([
      { nome, assinou: "anterior", assinouEm: expect.any(Date) },
      { nome, assinou: "atual", assinouEm: expect.any(Date) },
    ]);
    expect(f?.deliberacoes[0].responsavelId).toBeNull();
    // Só quem cuida vê quem assinou, também de quem já saiu.
    expect((await ficha(fica, id))?.assinaturasSemConta).toEqual([]);
    // Quem cuida sem ver a brigada ali tem a contagem, sem o nome.
    for (const semVer of [
      await pessoa(e, ["brigada.atas"]),
      {
        ...(await pessoa(e, ["brigada.atas"])),
        concessoes: [
          ...(await pessoa(e, ["brigada.atas"])).concessoes,
          ...(await pessoa(e, ["brigada.ver"], e.filial)).concessoes,
        ],
      },
    ]) {
      const dela = await ficha(semVer, id);
      expect([dela?.assinaturas, dela?.assinaturasSemConta]).toEqual([2, []]);
    }
    // Sem dono só fica pela conta apagada: a aplicação não cria uma assim, nem
    // com o nome de quem saiu. A recusa é da regra de linha (42501).
    await expect(
      em(e.ator, (tx) =>
        tx.insert(ataAssinatura).values({
          organizacaoId: e.ator.organizacaoId,
          ataId: id,
          membroId: null,
          nome: "Forjada",
          versaoDoTexto: 2,
        }),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      em(e.ator, (tx) =>
        tx.execute(sql`insert into ata_assinatura
          (organizacao_id, ata_id, nome, versao_do_texto)
          values (${e.ator.organizacaoId}, ${id}, 'Forjada', 1)`),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    expect((await ficha(e.ator, id))?.assinaturas).toBe(2);
    // Quem ficou e assinou continua sem poder sair da lista, no banco também.
    await expect(
      em(e.ator, (tx) =>
        tx
          .delete(ataParticipante)
          .where(eq(ataParticipante.membroId, fica.membroId)),
      ),
    ).rejects.toMatchObject({
      constraint: "ata_assinatura_participante_fk",
    });
    const [i] = (await consulta.listarAtas(e.ator)).itens;
    expect([i.participantes, i.assinaturas]).toEqual([1, 2]);
  });
});

describe("massa", () => {
  it("3.000 atas de 20.000 letras, 63.000 participantes e 20 assinando juntos", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    const gente: Ator[] = [];
    for (let i = 0; i < 20; i++) gente.push(await pessoa(e, []));
    await em(e.ator, async (tx) => {
      await tx.execute(sql`insert into ata
        (organizacao_id, numero, data, titulo, texto, situacao, versao_do_texto,
         criado_por, chave, envio, criado_em)
        select ${org}, n, ${HOJE}::date - (n % 900)::int, 'Reunião ' || n,
          repeat('a', 20000), 'publicada', 1, 'x', gen_random_uuid(), 'x',
          now() - interval '2 years'
          from generate_series(1, 3000) n`);
      await tx.execute(sql`insert into ata_versao
        (organizacao_id, ata_id, versao, titulo, texto, criado_por, criado_em)
        select ${org}, id, 1, titulo, 'x', 'x', now() - interval '2 years'
          from ata`);
      for (const p of [e.ator, ...gente]) {
        await tx.execute(sql`insert into ata_participante
          (organizacao_id, ata_id, membro_id)
          select ${org}, id, ${p.membroId} from ata`);
      }
      // Metade assinou tudo; a outra metade, nada.
      for (const p of gente.slice(0, 10)) {
        await tx.execute(sql`insert into ata_assinatura
          (organizacao_id, ata_id, membro_id, nome, versao_do_texto)
          select ${org}, id, ${p.membroId}, 'Fulana de Tal', 1 from ata`);
      }
      await tx.execute(sql`insert into ata_deliberacao
        (organizacao_id, ata_id, ordem, texto, responsavel_id, prazo)
        select ${org}, a.id, n, repeat('d', 1000), ${gente[0].membroId}, ${HOJE}::date
          from ata a, generate_series(1, 5) n`);
    });
    // Como dono: a aplicação não pode, e o Postgres pularia as tabelas calado.
    await comoDono(
      "analyze ata, ata_participante, ata_assinatura, ata_deliberacao, ata_versao",
    );
    const medir = async (
      nome: string,
      fn: () => Promise<unknown>,
      limite = 5_000,
    ) => {
      const t = performance.now();
      await fn();
      const ms = performance.now() - t;
      console.log(`[atas] ${nome}: ${ms.toFixed(0)} ms`);
      expect(ms).toBeLessThan(limite);
    };
    // O Painel e o menu fazem estas. O relógio aqui só pega desastre, porque a
    // máquina dos testes é dividida; quem pega regressão é o plano: nenhuma
    // leitura inteira das tabelas que crescem com as pessoas.
    const DO_MENU = 5_000;
    const [assinouTudo, nada] = [gente[0], gente[19]];
    for (const p of [assinouTudo, nada]) {
      const plano = await em(p, async (tx) =>
        (
          await tx.execute(sql`explain ${consulta.pendentesDe(p.membroId)}`)
        ).rows
          .map((l) => Object.values(l)[0])
          .join("\n"),
      );
      expect(plano).toContain("Index");
      expect(plano).not.toMatch(/Seq Scan on ata_(assinatura|participante)/);
    }
    await medir("lista de quem cuida", () => consulta.listarAtas(e.ator));
    await medir("lista de quem só participa", () => consulta.listarAtas(nada));
    await medir("lista, última página", () =>
      consulta.listarAtas(nada, { pagina: 59 }),
    );
    await medir(
      "para assinar, 3.000 pendentes",
      () => consulta.atasParaAssinar(nada),
      DO_MENU,
    );
    await medir(
      "para assinar, nenhuma pendente",
      () => consulta.atasParaAssinar(assinouTudo),
      DO_MENU,
    );
    await medir(
      "tem atas para ver",
      () => consulta.temAtasParaVer(nada),
      DO_MENU,
    );
    expect((await consulta.atasParaAssinar(nada)).total).toBe(3000);
    expect((await consulta.atasParaAssinar(assinouTudo)).total).toBe(0);
    const [{ id }] = (await consulta.listarAtas(nada)).itens;
    await medir("ficha de quem cuida", () => ficha(e.ator, id));
    await medir("ficha de quem participa", () => ficha(nada, id));
    const nova = await publicada(e, {
      participantes: gente.map((p) => p.membroId),
    });
    await medir("20 assinando juntos a mesma", () =>
      Promise.all(
        gente.map((p) => op.assinarAta(p, { id: nova, versaoDoTexto: 1 }, ip)),
      ),
    );
    expect((await ficha(e.ator, nova))?.assinaturas).toBe(20);
    await medir(
      "criar no teto (50 deliberações, 20.000 letras) e publicar",
      async () => {
        const outra = await criar(e, {
          participantes: gente.map((p) => p.membroId),
          deliberacoes: Array.from({ length: 50 }, (_, i) => ({
            texto: "d".repeat(1_000),
            responsavelId: gente[i % 20].membroId,
            prazo: HOJE,
          })),
          texto: "a".repeat(20_000),
        });
        await op.publicarAta(e.ator, { id: outra, versao: 1 }, ip, HOJE);
      },
    );
  }, 180_000);
});

describe("vejo outras", () => {
  it("só quem tem alcance em algum lugar vê atas além das suas", async () => {
    const e = await empresa();
    const vejo = async (quem: Ator) =>
      (await consulta.listarAtas(quem)).vejoOutras;
    expect(await vejo(e.ator)).toBe(true);
    expect(await vejo(await pessoa(e, ["brigada.ver"], e.matriz, e.p1))).toBe(
      true,
    );
    expect(await vejo(await pessoa(e, ["brigada.atas"], e.matriz))).toBe(true);
    expect(await vejo(await pessoa(e, []))).toBe(false);
  });
});
