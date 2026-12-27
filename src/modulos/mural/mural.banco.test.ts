import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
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
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import { somarDias } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { suspenderPessoa } from "@/modulos/organizacoes/pessoas";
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
import * as consulta from "./consulta";
import * as op from "./operacoes";
import { AVISOS_POR_PAGINA, cuidaDoMural } from "./regras";
import { aviso, leituraDeAviso } from "./schema";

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

/** Empresa com a Matriz (prédios P1 e P2) e uma Filial. */
async function empresa() {
  const dona = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(dona.id);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Mural",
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
  // Cargo pede ao menos uma permissão: sem nenhuma pedida, uma alheia ao mural.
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

const pedido = (muda: Partial<op.DadosDoAviso> = {}) => ({
  chave: randomUUID(),
  titulo: "Simulado",
  texto: "Sexta, 10h.\nNão use o elevador.",
  prioridade: "normal",
  valeDe: HOJE,
  ...muda,
});

const publicar = async (e: Empresa, muda: Partial<op.DadosDoAviso> = {}) =>
  (await op.criarAviso(e.ator, pedido(muda), ip)).id;

const titulos = async (ator: Ator) =>
  (await consulta.mural(ator, 0, HOJE)).itens.map((i) => i.titulo).sort();

const recusa = (fn: () => Promise<unknown>) =>
  fn().then(
    () => "passou",
    (erro: Error) => erro.message,
  );

let a: Empresa;
let b: Empresa;
beforeAll(async () => {
  ip = ipAleatorio();
  requisicao.ip = ip;
  a = await empresa();
  b = await empresa();
}, 60_000);

describe("isolamento", () => {
  it("o aviso de uma empresa não existe para a outra", async () => {
    const id = await publicar(a, { titulo: "Só de A" });
    expect(await titulos(b.ator)).toEqual([]);
    expect(await consulta.fichaDoAviso(b.ator, id, HOJE)).toBeNull();
    expect((await consulta.avisosQueCuido(b.ator, 0, HOJE))?.total).toBe(0);
    expect((await consulta.avisosNaoLidos(b.ator, HOJE)).total).toBe(0);
    for (const fn of [
      () => op.marcarComoLido(b.ator, { id, versao: 1 }, ip, HOJE),
      () => op.arquivarAviso(b.ator, { id }, ip),
      () => op.editarAviso(b.ator, { ...pedido(), id, versao: 1 }, ip),
    ]) {
      expect(await recusa(fn)).toBe("Aviso não encontrado.");
    }
    // Lugar de outra empresa não serve.
    expect(await recusa(() => publicar(b, { edificacaoId: a.p1 }))).toBe(
      "Este lugar não existe.",
    );
    await em(b.ator, async (tx) => {
      expect(await tx.select().from(aviso).where(eq(aviso.id, id))).toEqual([]);
    });
  });

  it("o banco não deixa apagar aviso nem mexer em leitura", async () => {
    const e = await empresa();
    const id = await publicar(e);
    await op.marcarComoLido(e.ator, { id, versao: 1 }, ip, HOJE);
    for (const fn of [
      () => em(e.ator, (tx) => tx.delete(aviso)),
      () => em(e.ator, (tx) => tx.delete(leituraDeAviso)),
      () =>
        em(e.ator, (tx) =>
          tx.execute(sql`update leitura_de_aviso set lido_em = now()`),
        ),
    ]) {
      await expect(fn()).rejects.toThrow();
    }
  });
});

describe("alcance", () => {
  it("vê quem tem cargo no lugar, dentro dele ou acima, sem permissão de mural", async () => {
    const e = await empresa();
    await publicar(e, { titulo: "empresa" });
    await publicar(e, { titulo: "matriz", unidadeId: e.matriz });
    await publicar(e, { titulo: "filial", unidadeId: e.filial });
    await publicar(e, { titulo: "p1", edificacaoId: e.p1 });
    await publicar(e, { titulo: "p2", edificacaoId: e.p2 });
    const semNada = await pessoa(e, [], e.matriz, e.p1);
    expect(await titulos(semNada)).toEqual(["empresa", "matriz", "p1"]);
    const daMatriz = await pessoa(e, [], e.matriz);
    expect(await titulos(daMatriz)).toEqual(["empresa", "matriz", "p1", "p2"]);
    expect(await titulos(e.ator)).toHaveLength(5);
  });

  it("publicar, editar e arquivar pedem brigada.mural no lugar", async () => {
    const e = await empresa();
    const daMatriz = await publicar(e, { unidadeId: e.matriz });
    const leitor = await pessoa(e, ["brigada.ver"], e.matriz);
    const doP1 = await pessoa(e, ["brigada.mural"], e.matriz, e.p1);
    for (const fn of [
      () => op.criarAviso(leitor, pedido({ unidadeId: e.matriz }), ip),
      () => op.criarAviso(doP1, pedido(), ip),
      () => op.criarAviso(doP1, pedido({ edificacaoId: e.p2 }), ip),
      () => op.arquivarAviso(doP1, { id: daMatriz }, ip),
      () => op.editarAviso(doP1, { ...pedido(), id: daMatriz, versao: 1 }, ip),
    ]) {
      expect(await recusa(fn)).toMatch("permissão");
    }
    expect(await consulta.avisosQueCuido(leitor, 0, HOJE)).toBeNull();
    const { id } = await op.criarAviso(
      doP1,
      pedido({ edificacaoId: e.p1 }),
      ip,
    );
    // Puxar para o próprio prédio um aviso maior do que ele: não.
    expect(
      await recusa(() =>
        op.editarAviso(
          doP1,
          { ...pedido({ edificacaoId: e.p1 }), id: daMatriz, versao: 1 },
          ip,
        ),
      ),
    ).toMatch("permissão");
    // O de um prédio que não vê responde como um id que não existe.
    const doOutro = await publicar(e, { edificacaoId: e.p2 });
    expect(
      await recusa(() => op.arquivarAviso(doP1, { id: doOutro }, ip)),
    ).toBe("Aviso não encontrado.");
    const cuidados = await consulta.avisosQueCuido(doP1, 0, HOJE);
    expect(cuidados?.itens.map((i) => i.id)).toEqual([id]);
    // Levar para um lugar que não cuida: não.
    expect(
      await recusa(() =>
        op.editarAviso(
          doP1,
          { ...pedido({ unidadeId: e.matriz }), id, versao: 1 },
          ip,
        ),
      ),
    ).toMatch("permissão");
  });

  it("quem perdeu o cargo enquanto o pedido esperava não grava", async () => {
    const e = await empresa();
    const id = await publicar(e);
    const chefe = await pessoa(e, ["brigada.mural"]);
    await em(e.ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, chefe.membroId)),
    );
    for (const fn of [
      () => op.criarAviso(chefe, pedido(), ip),
      () => op.editarAviso(chefe, { ...pedido(), id, versao: 1 }, ip),
      () => op.arquivarAviso(chefe, { id }, ip),
    ]) {
      expect(await recusa(fn)).toMatch(/permissão|não encontrado/);
    }
    expect((await consulta.fichaDoAviso(e.ator, id, HOJE))?.versao).toBe(1);
  });

  it("suspenso não publica nem lê com o ator de antes", async () => {
    const e = await empresa();
    const id = await publicar(e);
    const chefe = await pessoa(e, ["brigada.mural"]);
    await suspenderPessoa(e.ator, chefe.membroId, ip);
    expect(await recusa(() => op.criarAviso(chefe, pedido(), ip))).toMatch(
      "permissão",
    );
    expect(
      await recusa(() => op.marcarComoLido(chefe, { id, versao: 1 }, ip, HOJE)),
    ).toMatch("permissão");
  });
});

describe("leitura", () => {
  it("uma vez por pessoa; os nomes só com brigada.ver", async () => {
    const e = await empresa();
    const id = await publicar(e, { prioridade: "importante" });
    const leitor = await pessoa(e, [], e.matriz);
    const cuida = await pessoa(e, ["brigada.mural"]);
    expect(await consulta.avisosNaoLidos(leitor, HOJE)).toMatchObject({
      total: 1,
      importantes: 1,
      pendentes: [{ id }],
    });
    await op.marcarComoLido(leitor, { id, versao: 1 }, ip, HOJE);
    await Promise.all([
      op.marcarComoLido(leitor, { id, versao: 1 }, ip, HOJE),
      op.marcarComoLido(leitor, { id, versao: 1 }, ip, HOJE),
    ]);
    expect((await consulta.avisosNaoLidos(leitor, HOJE)).total).toBe(0);

    const semNomes = await consulta.fichaDoAviso(cuida, id, HOJE);
    expect([semNomes?.leituras, semNomes?.quemLeu]).toEqual([1, null]);
    const comNomes = await consulta.fichaDoAviso(e.ator, id, HOJE);
    expect(comNomes?.quemLeu).toHaveLength(1);
    const doLeitor = await consulta.fichaDoAviso(leitor, id, HOJE);
    expect([doLeitor?.leituras, doLeitor?.quemLeu]).toEqual([null, null]);
    expect(doLeitor?.pode).toEqual({
      editar: false,
      arquivar: false,
      marcarComoLido: false,
    });

    const registros = await em(e.ator, (tx) =>
      tx.select().from(auditoria).where(eq(auditoria.alvoId, id)),
    );
    expect(registros.map((r) => r.acao).sort()).toEqual([
      "aviso.lido",
      "aviso.publicado",
    ]);
    expect(JSON.stringify(registros)).not.toMatch(/Simulado|elevador/);
  });
});

describe("vigência e arquivo", () => {
  it("programado, vencido e arquivado saem do mural de quem lê", async () => {
    const e = await empresa();
    const leitor = await pessoa(e, []);
    const antes = await publicar(e, {
      titulo: "vencido",
      valeDe: somarDias(HOJE, -5),
      valeAte: somarDias(HOJE, -1),
    });
    const depois = await publicar(e, {
      titulo: "programado",
      valeDe: somarDias(HOJE, 1),
    });
    await publicar(e, { titulo: "no último dia", valeAte: HOJE });
    const fora = await publicar(e, { titulo: "arquivado" });
    await op.arquivarAviso(e.ator, { id: fora }, ip);
    await op.arquivarAviso(e.ator, { id: fora }, ip);
    expect(await titulos(leitor)).toEqual(["no último dia"]);
    for (const id of [antes, depois, fora]) {
      expect(await consulta.fichaDoAviso(leitor, id, HOJE)).toBeNull();
      expect(
        await recusa(() =>
          op.marcarComoLido(leitor, { id, versao: 1 }, ip, HOJE),
        ),
      ).toBe("Aviso não encontrado.");
    }
    const meus = await consulta.avisosQueCuido(e.ator, 0, HOJE);
    expect(meus?.itens.map((i) => i.situacao).sort()).toEqual([
      "arquivado",
      "programado",
      "vencido",
      "vigente",
    ]);
  });
});

describe("repetir e editar", () => {
  it("o mesmo envio não publica dois; editar pede a versão", async () => {
    const e = await empresa();
    const p = pedido();
    const um = await op.criarAviso(e.ator, p, ip);
    expect(await op.criarAviso(e.ator, p, ip)).toEqual(um);
    expect(
      await recusa(() => op.criarAviso(e.ator, { ...p, titulo: "Outro" }, ip)),
    ).toMatch("O primeiro envio já foi gravado");
    await op.marcarComoLido(e.ator, { id: um.id, versao: 1 }, ip, HOJE);
    await op.editarAviso(e.ator, { ...p, id: um.id, versao: 1 }, ip);
    expect(
      await recusa(() =>
        op.editarAviso(e.ator, { ...p, id: um.id, versao: 1 }, ip),
      ),
    ).toMatch("antes de você");
    const ficha = await consulta.fichaDoAviso(e.ator, um.id, HOJE);
    expect([ficha?.versao, ficha?.leituras]).toEqual([2, 1]);
  });
});

/** Avisos de outra pessoa, direto no banco, para chegar aos tetos. */
const encher = (e: Empresa, quantos: number, arquivados: boolean) =>
  em(e.ator, (tx) =>
    tx.execute(sql`insert into aviso
      (organizacao_id, titulo, texto, vale_de, publicado_por, chave, envio, arquivado_em)
      select ${e.ator.organizacaoId}, 'Antigo ' || n, 'texto', ${HOJE}::date,
        'outra-pessoa', gen_random_uuid(), 'x', ${arquivados ? sql`now()` : sql`null`}::timestamptz
        from generate_series(1, ${quantos}) n`),
  );

/** Cinco envios ao mesmo tempo: quantos passam e o que os outros ouvem. */
const juntos = async (e: Empresa, quantos = 5) => {
  const r = await Promise.all(
    Array.from({ length: quantos }, () => recusa(() => publicar(e))),
  );
  return {
    passaram: r.filter((x) => x === "passou").length,
    frases: [...new Set(r.filter((x) => x !== "passou"))],
  };
};

describe("tetos", () => {
  it("500 ativos; arquivar libera a vaga", async () => {
    const e = await empresa();
    await encher(e, 499, false);
    expect(await juntos(e)).toEqual({
      passaram: 1,
      frases: [
        "A empresa tem 500 avisos ativos. Arquive os antigos para publicar.",
      ],
    });
    const meus = await consulta.avisosQueCuido(e.ator, 0, HOJE);
    const id = meus?.itens[0].id as string;
    await op.arquivarAviso(e.ator, { id }, ip, HOJE);
    await publicar(e);
  }, 60_000);

  it("30 por pessoa no dia; ontem não conta, e o reenvio passa", async () => {
    const e = await empresa();
    const p = pedido();
    const { id } = await op.criarAviso(e.ator, p, ip);
    expect(await juntos(e, 34)).toEqual({
      passaram: 29,
      frases: ["Você já publicou 30 avisos hoje. Publique os próximos amanhã."],
    });
    expect(await op.criarAviso(e.ator, p, ip)).toEqual({ id });
    const outra = await pessoa(e, ["brigada.mural"]);
    await op.criarAviso(outra, pedido(), ip);
    await em(e.ator, (tx) =>
      tx.execute(
        sql`update aviso set criado_em = criado_em - interval '1 day' where id = ${id}`,
      ),
    );
    await publicar(e);
  }, 60_000);

  it("20.000 no total, sem mandar arquivar", async () => {
    const e = await empresa();
    await encher(e, 19_999, true);
    expect(await juntos(e)).toEqual({
      passaram: 1,
      frases: [
        "A empresa chegou ao limite de 20.000 avisos publicados. Edite um aviso ativo em vez de publicar outro.",
      ],
    });
  }, 90_000);

  it("título e texto mudam até a 200ª versão; o resto continua", async () => {
    const e = await empresa();
    const p = pedido();
    const { id } = await op.criarAviso(e.ator, p, ip);
    await em(e.ator, (tx) =>
      tx.update(aviso).set({ versao: 200 }).where(eq(aviso.id, id)),
    );
    const editar = (versao: number, muda: Partial<op.DadosDoAviso>) =>
      op.editarAviso(e.ator, { ...p, ...muda, id, versao }, ip, HOJE);
    await editar(200, { texto: "A última." });
    expect(await recusa(() => editar(201, { texto: "Mais uma." }))).toBe(
      "Este aviso já foi editado muitas vezes. Publique um aviso novo.",
    );
    await editar(201, { texto: "A última.", prioridade: "importante" });
  });
});

describe("os pontos da revisão", () => {
  it("vale a versão que já tinha o texto de agora", async () => {
    const e = await empresa();
    const p = pedido();
    const { id } = await op.criarAviso(e.ator, p, ip);
    await op.editarAviso(
      e.ator,
      { ...p, id, versao: 1, prioridade: "importante" },
      ip,
      HOJE,
    );
    const ler = (versao: number) =>
      op.marcarComoLido(e.ator, { id, versao }, ip, HOJE);
    for (const errada of [0, 3, 1.5]) {
      expect(await recusa(() => ler(errada))).toMatch("O aviso mudou");
    }
    await ler(1);
    const f = await consulta.fichaDoAviso(e.ator, id, HOJE);
    expect(f?.lidoEm).toBeTruthy();
  });

  it("prédio aberto em unidade arquivada não é lugar novo", async () => {
    const e = await empresa();
    const p = pedido({ edificacaoId: e.p1 });
    const { id } = await op.criarAviso(e.ator, p, ip);
    await em(e.ator, (tx) =>
      tx
        .update(unidade)
        .set({ arquivadoEm: new Date() })
        .where(eq(unidade.id, e.matriz)),
    );
    expect(await recusa(() => publicar(e, { edificacaoId: e.p2 }))).toBe(
      "Este lugar não existe.",
    );
    expect((await consulta.opcoesDoAviso(e.ator))?.edificacoes).toEqual([]);
    // O que já estava lá se edita, e o reenvio do primeiro pedido responde.
    await op.editarAviso(e.ator, { ...p, id, versao: 1 }, ip, HOJE);
    expect(await op.criarAviso(e.ator, p, ip)).toEqual({ id });
  });

  it("a chave de um aviso alheio não serve a quem não cuida dele", async () => {
    const e = await empresa();
    const p = pedido({ edificacaoId: e.p1 });
    await op.criarAviso(e.ator, p, ip);
    const doP2 = await pessoa(e, ["brigada.mural"], e.matriz, e.p2);
    for (const envio of [p, { ...p, titulo: "Outro" }]) {
      expect(await recusa(() => op.criarAviso(doP2, envio, ip))).toMatch(
        "permissão",
      );
    }
  });

  it("título longo diz o limite", async () => {
    const e = await empresa();
    expect(await recusa(() => publicar(e, { titulo: "a".repeat(121) }))).toBe(
      "O título vai até 120 letras.",
    );
  });
});

describe("editar depois de lido", () => {
  it("título ou texto volta a não lido; prioridade, validade e lugar, não", async () => {
    const e = await empresa();
    const leitor = await pessoa(e, [], e.matriz, e.p1);
    const p = pedido();
    const { id } = await op.criarAviso(e.ator, p, ip);
    const ler = (versao: number) =>
      op.marcarComoLido(leitor, { id, versao }, ip, HOJE);
    const editar = (versao: number, muda: Partial<op.DadosDoAviso>) =>
      op.editarAviso(e.ator, { ...p, ...muda, id, versao }, ip, HOJE);
    const estado = async () => {
      const f = await consulta.fichaDoAviso(e.ator, id, HOJE);
      const dele = await consulta.fichaDoAviso(leitor, id, HOJE);
      return [
        f?.leituras,
        f?.leiturasAntesDaEdicao,
        dele?.lidoEm !== null,
        dele?.mudouDepoisDeLido,
        (await consulta.avisosNaoLidos(leitor, HOJE)).total,
      ];
    };
    await ler(1);
    await editar(1, {
      prioridade: "importante",
      valeAte: somarDias(HOJE, 9),
      edificacaoId: e.p1,
    });
    expect(await estado()).toEqual([1, 0, true, false, 0]);
    await editar(2, { texto: "Mudou para as 14h." });
    expect(await estado()).toEqual([0, 1, false, true, 1]);
    // A tela ainda mostrava a anterior: não vale.
    expect(await recusa(() => ler(2))).toBe(
      "O aviso mudou. Abra de novo para ler.",
    );
    await ler(3);
    await ler(3);
    expect(await estado()).toEqual([1, 0, true, false, 0]);
    const meus = await consulta.avisosQueCuido(e.ator, 0, HOJE);
    expect([
      meus?.itens[0].leituras,
      meus?.itens[0].leiturasAntesDaEdicao,
    ]).toEqual([1, 0]);
    await editar(3, { titulo: "Simulado adiado", texto: "Mudou para as 14h." });
    const depois = await consulta.avisosQueCuido(e.ator, 0, HOJE);
    expect([
      depois?.itens[0].leituras,
      depois?.itens[0].leiturasAntesDaEdicao,
    ]).toEqual([0, 1]);
    // O histórico fica: as duas leituras, cada uma com a sua versão.
    const linhas = await em(e.ator, (tx) =>
      tx.select().from(leituraDeAviso).where(eq(leituraDeAviso.avisoId, id)),
    );
    expect(linhas.map((l) => l.versao).sort()).toEqual([1, 3]);
  });
});

describe("o que se mostra e o que se grava", () => {
  it("nome de quem publicou só para quem o vê", async () => {
    const e = await empresa();
    const daSede = await pessoa(e, ["brigada.ver"], e.matriz, e.p1);
    const autor = await pessoa(e, ["brigada.mural"], e.matriz, e.p1);
    const { id } = await op.criarAviso(
      autor,
      pedido({ edificacaoId: e.p1 }),
      ip,
    );
    const nome = async (ator: Ator) =>
      (await consulta.fichaDoAviso(ator, id, HOJE))?.publicadoPor;
    expect(await nome(daSede)).toBeTruthy();
    // Quem publicou foi para outra unidade: quem só vê a sede já não o vê.
    await em(e.ator, (tx) =>
      tx
        .update(atribuicaoCargo)
        .set({ unidadeId: e.filial, edificacaoId: null })
        .where(eq(atribuicaoCargo.membroId, autor.membroId)),
    );
    expect(await nome(daSede)).toBeNull();
    expect(await nome(e.ator)).toBeTruthy();
  });

  it("quem não cuida só age sobre o vigente; o resto não existe", async () => {
    const e = await empresa();
    const leitor = await pessoa(e, []);
    const fora = [
      await publicar(e, { valeDe: somarDias(HOJE, 1) }),
      await publicar(e, {
        valeDe: somarDias(HOJE, -3),
        valeAte: somarDias(HOJE, -1),
      }),
      await publicar(e),
    ];
    await op.arquivarAviso(e.ator, { id: fora[2] }, ip, HOJE);
    for (const id of fora) {
      for (const fn of [
        () => op.arquivarAviso(leitor, { id }, ip, HOJE),
        () => op.editarAviso(leitor, { ...pedido(), id, versao: 1 }, ip, HOJE),
      ]) {
        expect(await recusa(fn)).toBe("Aviso não encontrado.");
      }
    }
    const vigente = await publicar(e);
    expect(
      await recusa(() => op.arquivarAviso(leitor, { id: vigente }, ip, HOJE)),
    ).toMatch("permissão");
  });

  it("título e texto sem o que não se vê", async () => {
    const e = await empresa();
    for (const titulo of [
      "  ",
      "\u200b\u200b\u200b",
      "a\u200b",
      "\u202e\u202e",
    ]) {
      expect(await recusa(() => publicar(e, { titulo }))).toBe(
        "Escreva o título.",
      );
    }
    for (const texto of ["\u200b\u2060", "oi\u0007"]) {
      expect(await recusa(() => publicar(e, { texto }))).toBe(
        "Escreva o aviso.",
      );
    }
    const id = await publicar(e, {
      titulo: "Saída\u202e  norte",
      texto: "linha 1\r\nlinha\u2066 2 👨\u200d🚒",
    });
    const f = await consulta.fichaDoAviso(e.ator, id, HOJE);
    expect([f?.titulo, f?.texto]).toEqual([
      "Saída norte",
      "linha 1\nlinha 2 👨\u200d🚒",
    ]);
  });

  it("o banco recusa o que passa do tamanho", async () => {
    const e = await empresa();
    const id = await publicar(e);
    for (const muda of [
      { titulo: "a".repeat(121) },
      { texto: "a".repeat(4_001) },
    ]) {
      await expect(
        em(e.ator, (tx) => tx.update(aviso).set(muda).where(eq(aviso.id, id))),
      ).rejects.toThrow();
    }
  });

  it("ao mudar de lugar, a auditoria guarda o antigo e o novo", async () => {
    const e = await empresa();
    const p = pedido({ edificacaoId: e.p1 });
    const { id } = await op.criarAviso(e.ator, p, ip);
    await op.editarAviso(
      e.ator,
      { ...p, id, versao: 1, edificacaoId: e.p2 },
      ip,
      HOJE,
    );
    // E a lista da auditoria diz de onde para onde, nos dois sentidos.
    const onde = async () =>
      (await listarAuditoria(e.ator)).itens
        .filter((r) => r.acao === "aviso.editado")
        .map((r) => [r.campos.de, r.campos.onde]);
    expect(await onde()).toEqual([["P1", "P2"]]);
    await op.editarAviso(
      e.ator,
      { ...p, id, versao: 2, edificacaoId: null },
      ip,
      HOJE,
    );
    await op.editarAviso(
      e.ator,
      { ...p, id, versao: 3, edificacaoId: e.p1 },
      ip,
      HOJE,
    );
    expect(await onde()).toEqual([
      ["a empresa inteira", "P1"],
      ["P2", undefined],
      ["P1", "P2"],
    ]);
    const [edicao] = (
      await em(e.ator, (tx) =>
        tx.select().from(auditoria).where(eq(auditoria.alvoId, id)),
      )
    ).filter(
      (r) =>
        r.acao === "aviso.editado" &&
        (r.dados as { edificacaoId?: string }).edificacaoId === e.p2,
    );
    expect(edicao.dados).toEqual({
      unidadeId: e.matriz,
      edificacaoId: e.p2,
      de: { unidadeId: e.matriz, edificacaoId: e.p1 },
    });
  });
});

describe("massa", () => {
  it("nos tetos: 500 ativos, 20.000 no total, 200 versões lidas", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    const leitores: Ator[] = [];
    for (let i = 0; i < 20; i++) leitores.push(await pessoa(e, []));
    await em(e.ator, async (tx) => {
      // 449 ativos de 4.000 letras, 19.500 arquivados e, depois, 51 novos.
      await tx.execute(sql`insert into aviso
        (organizacao_id, titulo, texto, prioridade, vale_de, publicado_por, chave, envio, arquivado_em)
        select ${org}, 'Aviso ' || n, repeat('a', 4000),
          case when n % 10 = 0 then 'importante' else 'normal' end,
          ${HOJE}::date - (n % 700)::int, 'massa', gen_random_uuid(), 'x',
          case when n > 449 then now() end
          from generate_series(1, 19949) n`);
      for (const p of [e.ator, ...leitores]) {
        await tx.execute(sql`insert into leitura_de_aviso
          (organizacao_id, aviso_id, membro_id, versao)
          select ${org}, id, ${p.membroId}, 1 from aviso where arquivado_em is null`);
      }
    });
    const medir = async (nome: string, fn: () => Promise<unknown>) => {
      const t = performance.now();
      await fn();
      const ms = performance.now() - t;
      console.log(`[mural] ${nome}: ${ms.toFixed(0)} ms`);
      expect(ms).toBeLessThan(5_000);
    };
    await medir("mural", () => consulta.mural(e.ator, 0, HOJE));
    await medir("não lidos", () => consulta.avisosNaoLidos(e.ator, HOJE));
    // Quem não tem nenhum por ler paga o mesmo, na fila do menu.
    const novato = await pessoa(e, []);
    await medir("não lidos, sem nenhuma leitura", () =>
      consulta.avisosNaoLidos(novato, HOJE),
    );
    await medir("que cuido", () => consulta.avisosQueCuido(e.ator, 0, HOJE));
    // Cada "li" passa pela fila da empresa, e a tela marca ao abrir.
    const novos = (
      await em(e.ator, (tx) =>
        tx
          .insert(aviso)
          .values(
            Array.from({ length: 51 }, () => ({
              organizacaoId: org,
              titulo: "Novo",
              texto: "texto",
              valeDe: HOJE,
              publicadoPor: "massa",
              chave: randomUUID(),
              envio: "x",
            })),
          )
          .returning({ id: aviso.id }),
      )
    ).map((a) => a.id);
    const [novo, ...outros] = novos;
    // Nos dois tetos ao mesmo tempo, vale a frase do que não se resolve
    // arquivando.
    expect(await recusa(() => publicar(e))).toMatch("limite de 20.000");
    await medir("20 marcando juntos o mesmo", () =>
      Promise.all(
        leitores.map((p) =>
          op.marcarComoLido(p, { id: novo, versao: 1 }, ip, HOJE),
        ),
      ),
    );
    // O máximo por pessoa: uma leitura por versão de texto.
    await em(e.ator, (tx) =>
      tx.execute(sql`insert into leitura_de_aviso
        (organizacao_id, aviso_id, membro_id, versao)
        select ${org}, ${novo}, m, n
          from generate_series(2, 201) n,
            unnest(array[${sql.join(
              [e.ator, ...leitores].map((p) => sql`${p.membroId}::uuid`),
              sql`, `,
            )}]) m
        on conflict do nothing`),
    );
    await medir("ficha com 4.200 leituras, outro leitor", () =>
      consulta.fichaDoAviso(leitores[0], novo, HOJE),
    );
    await medir("ficha com 4.200 leituras, quem cuida", () =>
      consulta.fichaDoAviso(e.ator, novo, HOJE),
    );
    await medir("não lidos de quem leu 200 versões", () =>
      consulta.avisosNaoLidos(e.ator, HOJE),
    );
    await medir("50 marcando juntos", () =>
      Promise.all(
        outros.map((id, i) =>
          op.marcarComoLido(leitores[i % 20], { id, versao: 1 }, ip, HOJE),
        ),
      ),
    );
  }, 120_000);
});

describe("quem cuida: o corte no banco", () => {
  it("dá a mesma lista do corte na memória, em 20.000 avisos de cinco lugares", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    await em(e.ator, (tx) =>
      tx.execute(sql`insert into aviso
        (organizacao_id, titulo, texto, prioridade, vale_de, publicado_por,
         chave, envio, arquivado_em, unidade_id, edificacao_id, criado_em)
        select ${org}, 'Aviso ' || n, 'texto', 'normal',
          ${HOJE}::date - (n % 700)::int, 'massa', gen_random_uuid(), 'x',
          case when n % 3 = 0 then now() end,
          case n % 5 when 0 then null when 4 then ${e.filial}::uuid
            else ${e.matriz}::uuid end,
          case n % 5 when 2 then ${e.p1}::uuid when 3 then ${e.p2}::uuid end,
          -- Muitos no mesmo instante: o desempate pelo id também conta.
          now() - make_interval(mins => (n / 7)::int)
          from generate_series(1, 20000) n`),
    );
    const MURAL = ["brigada.mural"];
    const atores = {
      "empresa inteira": e.ator,
      matriz: await pessoa(e, MURAL, e.matriz),
      filial: await pessoa(e, MURAL, e.filial),
      p1: await pessoa(e, MURAL, e.matriz, e.p1),
      p2: await pessoa(e, MURAL, e.matriz, e.p2),
    };
    const esperados = {
      "empresa inteira": 20000,
      matriz: 12000,
      filial: 4000,
      p1: 4000,
      p2: 4000,
    };
    for (const [nome, ator] of Object.entries(atores)) {
      // O corte de antes: tudo na memória, pela regra de `cuidaDoMural`.
      const naMemoria = (
        await em(ator, (tx) =>
          tx
            .select({
              id: aviso.id,
              unidadeId: aviso.unidadeId,
              edificacaoId: aviso.edificacaoId,
            })
            .from(aviso)
            .orderBy(desc(aviso.criadoEm), aviso.id),
        )
      )
        .filter((a) => cuidaDoMural(ator, a))
        .map((a) => a.id);
      expect(naMemoria, nome).toHaveLength(
        esperados[nome as keyof typeof esperados],
      );
      const paginas = Math.ceil(naMemoria.length / AVISOS_POR_PAGINA);
      for (const pagina of [
        0,
        1,
        Math.floor(paginas / 2),
        paginas - 1,
        paginas,
      ]) {
        const r = await consulta.avisosQueCuido(ator, pagina, HOJE);
        const desde = pagina * AVISOS_POR_PAGINA;
        expect(
          r?.itens.map((a) => a.id),
          `${nome}, página ${pagina}`,
        ).toEqual(naMemoria.slice(desde, desde + AVISOS_POR_PAGINA));
        expect([r?.total, r?.temMais]).toEqual([
          naMemoria.length,
          desde + AVISOS_POR_PAGINA < naMemoria.length,
        ]);
      }
      const tempos: number[] = [];
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        await consulta.avisosQueCuido(ator, 0, HOJE);
        tempos.push(performance.now() - t);
      }
      console.log(`[cuida] ${nome}: ${Math.min(...tempos).toFixed(0)} ms`);
    }
  }, 180_000);
});

describe("não lidos primeiro, antes da página", () => {
  it("um não lido antigo vem na primeira página, à frente dos já lidos", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    await em(e.ator, async (tx) => {
      // Cinquenta de hoje, um deles importante, todos lidos.
      await tx.execute(sql`insert into aviso
        (organizacao_id, titulo, texto, prioridade, vale_de, publicado_por, chave, envio)
        select ${org}, 'Lido ' || n, 'texto',
          case when n = 1 then 'importante' else 'normal' end,
          ${HOJE}::date, 'outra-pessoa', gen_random_uuid(), 'x'
          from generate_series(1, 50) n`);
      await tx.execute(sql`insert into leitura_de_aviso
        (organizacao_id, aviso_id, membro_id, versao)
        select ${org}, id, ${e.ator.membroId}, 1 from aviso`);
      await tx.execute(sql`insert into aviso
        (organizacao_id, titulo, texto, vale_de, publicado_por, chave, envio)
        values (${org}, 'Antigo por ler', 'texto', ${HOJE}::date - 300,
          'outra-pessoa', gen_random_uuid(), 'x')`);
    });
    const primeira = await consulta.mural(e.ator, 0, HOJE);
    expect(primeira.total).toBe(51);
    expect(primeira.itens.slice(0, 2).map((i) => i.titulo)).toEqual([
      "Antigo por ler",
      // Entre os lidos, o importante continua na frente.
      "Lido 1",
    ]);
    const segunda = await consulta.mural(e.ator, 1, HOJE);
    expect(segunda.itens.map((i) => i.lidoEm === null)).toEqual([false]);
  });
});
