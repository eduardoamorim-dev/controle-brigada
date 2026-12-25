import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { auditoria } from "@/modulos/auditoria/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { travarEquipe } from "@/modulos/organizacoes/equipe";
import { type Ator, podeConceder } from "@/modulos/organizacoes/pode";
import type { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  atribuicaoCargo,
  edificacao,
  membro,
  permissaoAvulsa,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import * as acoes from "./acoes";
import {
  arvoreDaEdificacao,
  estruturaDaEmpresa,
  estruturaPronta,
  type NoLocal,
  pessoasSoAqui,
} from "./consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
  moverEdificacao,
  renomearEdificacao,
  reordenarEdificacoes,
} from "./edificacoes";
import {
  arquivarLocal,
  criarLocais,
  editarLocal,
  moverLocal,
  reordenarLocais,
} from "./locais";
import { local } from "./schema";
import {
  arquivarUnidade,
  criarUnidade,
  renomearUnidade,
  reordenarUnidades,
} from "./unidades";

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
});

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem acesso");
  return contexto.ator;
}

async function empresa() {
  const dona = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(dona.id);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Estrutura",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(dona.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  return { ator, matriz: matriz.id, cookie: dona.cookie };
}

/** Alguém com um cargo de um só alcance. */
async function pessoa(
  dono: Ator,
  cargoId: string,
  unidadeId: string | null = null,
  edificacaoId: string | null = null,
) {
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

const formulario = (campos: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) {
    for (const v of [valor].flat()) f.append(nome, v);
  }
  return f;
};

const cargoQueCuida = async (ator: Ator) =>
  (
    await criarCargo(
      ator,
      { nome: "Zelador", descricao: "", permissoes: ["empresa.estrutura"] },
      ip,
    )
  ).id;

async function recusa(acao: () => Promise<unknown>) {
  try {
    await acao();
  } catch (erro) {
    return (erro as Error).message;
  }
  return "passou";
}

async function predio(
  ator: Ator,
  unidadeId: string,
  nome = "Prédio",
  pavimentos = ["Térreo", "1º andar"],
  setores: string[] = [],
) {
  const { id } = await criarEdificacao(
    ator,
    { unidadeId, nome, pavimentos, setores },
    ip,
  );
  return id;
}

async function locaisDe(ator: Ator, edificacaoId: string, arquivados = false) {
  const achada = await arvoreDaEdificacao(ator, edificacaoId, { arquivados });
  return achada?.edificacao.locais ?? [];
}

/** "Térreo(Corredor,Copa) 1º andar" */
const desenho = (locais: NoLocal[]): string =>
  locais
    .map((l) => `${l.nome}${l.filhos.length ? `(${desenho(l.filhos)})` : ""}`)
    .join(",");

function todos(locais: NoLocal[]): NoLocal[] {
  return locais.flatMap((l) => [l, ...todos(l.filhos)]);
}

async function no(ator: Ator, edificacaoId: string, nome: string) {
  const achado = todos(await locaisDe(ator, edificacaoId, true)).find(
    (l) => l.nome === nome,
  );
  if (!achado) throw new Error(`sem o local ${nome}`);
  return achado;
}

const novoLocal = (
  ator: Ator,
  edificacaoId: string,
  nomes: string[],
  paiId: string | null = null,
) => criarLocais(ator, { edificacaoId, paiId, tipo: "setor", nomes }, ip);

describe("criar", () => {
  it("o prédio nasce com andares e setores, em um registro de auditoria", async () => {
    const e = await empresa();
    expect(await estruturaPronta(e.ator)).toBe(false);
    const id = await predio(
      e.ator,
      e.matriz,
      "Prédio",
      ["1º subsolo", "Térreo", "1º andar"],
      ["Corredor", "Escada"],
    );
    expect(desenho(await locaisDe(e.ator, id))).toBe(
      "1º subsolo(Corredor,Escada),Térreo(Corredor,Escada),1º andar(Corredor,Escada)",
    );
    expect(await estruturaPronta(e.ator)).toBe(true);
    const registros = await comContexto(e.ator, (tx) =>
      tx.select().from(auditoria).where(eq(auditoria.acao, "local.criados")),
    );
    expect(registros).toHaveLength(1);
    expect(registros[0].dados).toMatchObject({ quantidade: 9 });
    const [u] = await estruturaDaEmpresa(e.ator);
    expect(u.edificacoes[0].totais).toEqual({
      pavimentos: 3,
      setoresEAreas: 6,
    });
    const muitos = (n: number, p: string) =>
      Array.from({ length: n }, (_, i) => `${p}${i}`);
    expect(
      await recusa(() =>
        predio(e.ator, e.matriz, "Grande", muitos(100, "P"), muitos(10, "S")),
      ),
    ).toMatch("1000 locais por envio");
  });

  it("ou entra tudo, ou nada", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz);
    const nada = async (nomes: string[], mensagem: string | RegExp) => {
      expect(await recusa(() => novoLocal(e.ator, id, nomes))).toMatch(
        mensagem,
      );
    };
    await nada(["Copa", "terreo"], "Já existe aqui: terreo");
    await nada(["Copa", "COPA"], "COPA aparece duas vezes.");
    await nada(["  "], "Escreva pelo menos um nome.");
    await nada(["x".repeat(81)], /1 a 80 letras/);
    await nada(
      Array.from({ length: 101 }, (_, i) => `Sala ${i}`),
      "São no máximo 100 por vez.",
    );
    expect(
      await recusa(() =>
        predio(
          e.ator,
          e.matriz,
          "Outro",
          ["Térreo"],
          Array.from({ length: 11 }, (_, i) => `S${i}`),
        ),
      ),
    ).toBe("São no máximo 10 por vez.");
    expect(await recusa(() => predio(e.ator, e.matriz, "prédio"))).toBe(
      "Já existe uma edificação com este nome nesta unidade.",
    );
    expect(desenho(await locaisDe(e.ator, id))).toBe("Térreo,1º andar");
    expect((await estruturaDaEmpresa(e.ator))[0].edificacoes).toHaveLength(1);
  });
});

describe("a árvore", () => {
  it("cinco níveis no máximo e sem ciclo, no código e no banco", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz, "Prédio", ["N1"]);
    let pai = (await no(e.ator, id, "N1")).id;
    for (const nome of ["N2", "N3", "N4", "N5"]) {
      pai = (await novoLocal(e.ator, id, [nome], pai)).ids[0];
    }
    expect(await recusa(() => novoLocal(e.ator, id, ["N6"], pai))).toMatch(
      "até 5 níveis",
    );
    // Setores repetidos pedem dois níveis.
    const quatro = (await no(e.ator, id, "N4")).id;
    expect(
      await recusa(() =>
        criarLocais(
          e.ator,
          {
            edificacaoId: id,
            paiId: quatro,
            tipo: "pavimento",
            nomes: ["x"],
            setores: ["y"],
          },
          ip,
        ),
      ),
    ).toMatch("até 5 níveis");
    const n1 = await no(e.ator, id, "N1");
    const n3 = await no(e.ator, id, "N3");
    const mover = (alvo: NoLocal, paiId: string) =>
      recusa(() =>
        moverLocal(e.ator, alvo.id, { paiId, versao: alvo.versao }, ip),
      );
    expect(await mover(n1, n3.id)).toMatch("dentro dele mesmo");
    const [outro] = (await novoLocal(e.ator, id, ["Solto"])).ids;
    const dois = await no(e.ator, id, "N2");
    // N2 leva mais três níveis: sob Solto cabe, sob um filho de Solto não.
    const [filho] = (await novoLocal(e.ator, id, ["Filho"], outro)).ids;
    expect(await mover(dois, filho)).toMatch("até 5 níveis");
    expect(await mover(dois, outro)).toBe("passou");

    const noBanco = (alvo: string, paiId: string) =>
      expect(
        comContexto(e.ator, (tx) =>
          tx.update(local).set({ paiId }).where(eq(local.id, alvo)),
        ),
      ).rejects.toMatchObject({ code: "23514" });
    await noBanco(outro, pai);
    await noBanco(pai, pai);
    await noBanco(filho, pai);
  });

  it("o banco recusa pai de outro prédio e apagar", async () => {
    const e = await empresa();
    const um = await predio(e.ator, e.matriz, "Um");
    const dois = await predio(e.ator, e.matriz, "Dois");
    const pai = (await no(e.ator, um, "Térreo")).id;
    await expect(
      comContexto(e.ator, (tx) =>
        tx.insert(local).values({
          organizacaoId: e.ator.organizacaoId,
          edificacaoId: dois,
          paiId: pai,
          nome: "x",
          tipo: "setor",
        }),
      ),
    ).rejects.toMatchObject({ constraint: "local_pai_fk" });
    // Nem um local em prédio de outra empresa.
    const outra = await empresa();
    const deFora = await predio(outra.ator, outra.matriz);
    await expect(
      comContexto(e.ator, (tx) =>
        tx.insert(local).values({
          organizacaoId: e.ator.organizacaoId,
          edificacaoId: deFora,
          nome: "x",
          tipo: "setor",
        }),
      ),
    ).rejects.toMatchObject({ constraint: "local_edificacao_fk" });
    for (const tabela of [local, edificacao, unidade]) {
      await expect(
        comContexto(e.ator, (tx) => tx.delete(tabela)),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("dois movimentos cruzados ao mesmo tempo: um só passa", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz, "Prédio", ["A", "B"]);
    const a = await no(e.ator, id, "A");
    const b = await no(e.ator, id, "B");
    const r = await Promise.all([
      recusa(() =>
        moverLocal(e.ator, a.id, { paiId: b.id, versao: a.versao }, ip),
      ),
      recusa(() =>
        moverLocal(e.ator, b.id, { paiId: a.id, versao: b.versao }, ip),
      ),
    ]);
    expect(r.filter((x) => x === "passou")).toHaveLength(1);
  });

  it("versão velha não grava por cima", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz);
    const terreo = await no(e.ator, id, "Térreo");
    const editar = (nome: string) =>
      recusa(() =>
        editarLocal(
          e.ator,
          terreo.id,
          { nome, tipo: "pavimento", versao: terreo.versao },
          ip,
        ),
      );
    expect(await editar("Recepção")).toBe("passou");
    expect(await editar("Saguão")).toMatch("mudou enquanto");
    const [u] = await estruturaDaEmpresa(e.ator);
    await renomearUnidade(e.ator, u.id, { nome: "Sede", versao: u.versao }, ip);
    expect(
      await recusa(() =>
        renomearUnidade(e.ator, u.id, { nome: "Outra", versao: u.versao }, ip),
      ),
    ).toMatch("mudou enquanto");
  });

  it("reordenar: o que nasceu no meio vai para o fim", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz, "Prédio", ["A", "B"]);
    const ids = (await locaisDe(e.ator, id)).map((l) => l.id);
    await novoLocal(e.ator, id, ["C"]);
    await reordenarLocais(
      e.ator,
      { edificacaoId: id, ids: [ids[1], randomUUID(), ids[0], ids[1]] },
      ip,
    );
    expect(desenho(await locaisDe(e.ator, id))).toBe("B,A,C");
    expect(
      await recusa(() =>
        reordenarLocais(e.ator, { edificacaoId: id, ids: [randomUUID()] }, ip),
      ),
    ).toMatch("A lista mudou");

    const outra = (await criarUnidade(e.ator, "Filial", ip)).id;
    await reordenarUnidades(e.ator, [outra, e.matriz], ip);
    expect((await estruturaDaEmpresa(e.ator)).map((u) => u.nome)).toEqual([
      "Filial",
      "Matriz",
    ]);
    const segundo = await predio(e.ator, e.matriz, "Anexo");
    await reordenarEdificacoes(
      e.ator,
      { unidadeId: e.matriz, ids: [segundo, id] },
      ip,
    );
    const [, matriz] = await estruturaDaEmpresa(e.ator);
    expect(matriz.edificacoes.map((x) => x.nome)).toEqual(["Anexo", "Prédio"]);
  });
});

describe("arquivar", () => {
  it("esconde o que está dentro e devolve como estava", async () => {
    const e = await empresa();
    const id = await predio(
      e.ator,
      e.matriz,
      "Prédio",
      ["Térreo", "1º andar"],
      ["Copa", "Sala"],
    );
    const terreo = await no(e.ator, id, "Térreo");
    const [copa, sala] = terreo.filhos;
    await arquivarLocal(e.ator, copa.id, true, ip);
    await arquivarLocal(e.ator, terreo.id, true, ip);
    expect(desenho(await locaisDe(e.ator, id))).toBe("1º andar(Copa,Sala)");
    expect(desenho(await locaisDe(e.ator, id, true))).toBe(
      "Térreo(Copa,Sala),1º andar(Copa,Sala)",
    );

    const dentro = [
      () => novoLocal(e.ator, id, ["Nova"], terreo.id),
      () => novoLocal(e.ator, id, ["Nova"], sala.id),
      () => arquivarLocal(e.ator, copa.id, false, ip),
    ];
    for (const operacao of dentro) {
      expect(await recusa(operacao)).toMatch("está arquivado");
    }
    // O nome ficou livre; quem o pegou impede a volta.
    const [nova] = (await novoLocal(e.ator, id, ["Térreo"])).ids;
    expect(
      await recusa(() => arquivarLocal(e.ator, terreo.id, false, ip)),
    ).toMatch("Já existe Térreo");
    await arquivarLocal(e.ator, nova, true, ip);
    await arquivarLocal(e.ator, terreo.id, false, ip);
    expect(desenho(await locaisDe(e.ator, id))).toBe(
      "Térreo(Sala),1º andar(Copa,Sala)",
    );
  });

  it("edificação e unidade; a última unidade fica", async () => {
    const e = await empresa();
    expect(
      await recusa(() => arquivarUnidade(e.ator, e.matriz, true, ip)),
    ).toBe("A empresa precisa de pelo menos uma unidade ativa.");
    const id = await predio(e.ator, e.matriz);
    await arquivarEdificacao(e.ator, id, true, ip);
    expect(await estruturaPronta(e.ator)).toBe(false);
    expect((await estruturaDaEmpresa(e.ator))[0].edificacoes).toEqual([]);
    expect(await recusa(() => novoLocal(e.ator, id, ["X"]))).toMatch(
      "arquivada",
    );
    // Abre só para leitura.
    expect((await arvoreDaEdificacao(e.ator, id))?.edificacao.arquivado).toBe(
      true,
    );
    await arquivarEdificacao(e.ator, id, false, ip);

    await criarUnidade(e.ator, "Filial", ip);
    await arquivarUnidade(e.ator, e.matriz, true, ip);
    expect((await estruturaDaEmpresa(e.ator)).map((u) => u.nome)).toEqual([
      "Filial",
    ]);
    expect(await estruturaPronta(e.ator)).toBe(false);
    expect(await recusa(() => novoLocal(e.ator, id, ["X"]))).toMatch(
      "arquivada",
    );
    await arquivarUnidade(e.ator, e.matriz, false, ip);
    expect(await estruturaPronta(e.ator)).toBe(true);
  });
});

describe("mover edificação", () => {
  it("diz quem perde e ganha, e só move com o sim", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const id = await predio(e.ator, e.matriz);
    const cargoId = await cargoQueCuida(e.ator);
    const soDoPredio = await pessoa(e.ator, cargoId, e.matriz, id);
    const daMatriz = await pessoa(e.ator, cargoId, e.matriz);
    await pessoa(e.ator, cargoId, filial);
    const mover = async (ator: Ator, confirmacao?: string) => {
      const achada = await arvoreDaEdificacao(e.ator, id);
      const versao = achada?.edificacao.versao ?? "";
      return moverEdificacao(
        ator,
        id,
        { unidadeId: filial, versao, confirmacao },
        ip,
      );
    };
    // Quem cuida só do prédio, ou de uma das unidades, não o tira de onde está.
    for (const ator of [soDoPredio, daMatriz]) {
      expect(await recusa(() => mover(ator))).toMatch("permissão");
    }
    const aviso = await mover(e.ator);
    expect(aviso.confirmar?.perdem).toHaveLength(1);
    expect(aviso.confirmar?.ganham).toHaveLength(1);
    expect((await mover(e.ator, "0".repeat(16))).confirmar).toBeDefined();
    expect((await arvoreDaEdificacao(e.ator, id))?.unidade.nome).toBe("Matriz");

    const feito = await mover(e.ator, aviso.confirmar?.confirmacao);
    expect(feito.confirmar).toBeUndefined();
    const achada = await arvoreDaEdificacao(e.ator, id);
    expect(achada?.unidade.nome).toBe("Filial");
    expect(desenho(achada?.edificacao.locais ?? [])).toBe("Térreo,1º andar");
    // O cargo só no prédio foi junto, e continua valendo.
    const depois = await atorDe(soDoPredio.usuarioId);
    expect(depois.concessoes).toEqual([
      { permissao: "empresa.estrutura", unidadeId: filial, edificacaoId: id },
    ]);
  });

  it("sem ninguém afetado, move direto", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const id = await predio(e.ator, e.matriz);
    const versao =
      (await arvoreDaEdificacao(e.ator, id))?.edificacao.versao ?? "";
    const r = await moverEdificacao(
      e.ator,
      id,
      { unidadeId: filial, versao },
      ip,
    );
    expect(r).toEqual({ nome: "Prédio", unidade: "Filial" });
  });

  it("arquivar diz quantos têm cargo só ali", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz);
    const cargoId = await cargoQueCuida(e.ator);
    await pessoa(e.ator, cargoId, e.matriz, id);
    await pessoa(e.ator, cargoId, e.matriz);
    expect(await pessoasSoAqui(e.ator)).toEqual({ [id]: 1, [e.matriz]: 2 });
    expect(await arquivarEdificacao(e.ator, id, true, ip)).toEqual({
      nome: "Prédio",
      pessoasSoAqui: 1,
    });
  });
});

describe("nomes repetidos e unidade arquivada", () => {
  /** A mensagem e o campo em que ela volta. */
  async function recusaCom(acao: () => Promise<unknown>) {
    try {
      await acao();
    } catch (erro) {
      const { message, campo } = erro as RegraDeNegocio;
      return [message, campo];
    }
    return ["passou"];
  }

  const versaoDoPredio = async (ator: Ator, id: string) =>
    (await arvoreDaEdificacao(ator, id))?.edificacao.versao ?? "";

  it("cada recusa volta no campo que existe na tela", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial  Norte", ip)).id;
    expect(
      await recusaCom(() => criarUnidade(e.ator, "filial norte", ip)),
    ).toEqual(["Já existe uma unidade com este nome.", "nome"]);
    await arquivarUnidade(e.ator, filial, true, ip);
    await criarUnidade(e.ator, "Filial Norte", ip);
    expect(
      await recusaCom(() => arquivarUnidade(e.ator, filial, false, ip)),
    ).toEqual(["Já existe uma unidade com este nome.", undefined]);

    const id = await predio(e.ator, e.matriz, "Sede", ["Sala 1", "Outro"]);
    const outra = (await criarUnidade(e.ator, "Sul", ip)).id;
    await predio(e.ator, outra, "SEDE");
    const versao = await versaoDoPredio(e.ator, id);
    expect(
      await recusaCom(() =>
        moverEdificacao(e.ator, id, { unidadeId: outra, versao }, ip),
      ),
    ).toEqual(["Já existe uma edificação com este nome em Sul.", "unidadeId"]);
    await arquivarEdificacao(e.ator, id, true, ip);
    await predio(e.ator, e.matriz, "sede");
    expect(
      await recusaCom(() => arquivarEdificacao(e.ator, id, false, ip)),
    ).toEqual([
      "Já existe uma edificação com este nome nesta unidade.",
      undefined,
    ]);
  });

  it("locais: espaços a mais, mover e reativar com nome repetido", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz, "Sede", ["Térreo", "Copa"]);
    expect(
      await recusa(() => novoLocal(e.ator, id, ["Sala  1", "Sala 1"])),
    ).toBe("Sala 1 aparece duas vezes.");
    const terreo = await no(e.ator, id, "Térreo");
    const [dentro] = (await novoLocal(e.ator, id, ["copa"], terreo.id)).ids;
    const versao = (await no(e.ator, id, "copa")).versao;
    expect(
      await recusaCom(() =>
        moverLocal(e.ator, dentro, { paiId: null, versao }, ip),
      ),
    ).toEqual([
      "Já existe copa direto na edificação. Mude o nome antes de mover.",
      "paiId",
    ]);
    await arquivarLocal(e.ator, dentro, true, ip);
    await novoLocal(e.ator, id, ["Copa"], terreo.id);
    expect(
      await recusaCom(() => arquivarLocal(e.ator, dentro, false, ip)),
    ).toEqual([
      "Já existe copa em Térreo. Mude o nome dele antes de reativar este.",
      undefined,
    ]);
  });

  it("em unidade arquivada nada muda, nem sai dela", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const id = await predio(e.ator, filial);
    const fora = await predio(e.ator, e.matriz, "Fora");
    const terreo = await no(e.ator, id, "Térreo");
    const versao = await versaoDoPredio(e.ator, id);
    const versaoDeFora = await versaoDoPredio(e.ator, fora);
    await arquivarUnidade(e.ator, filial, true, ip);
    const tentativas = [
      () => renomearEdificacao(e.ator, id, { nome: "xx", versao }, ip),
      () => moverEdificacao(e.ator, id, { unidadeId: e.matriz, versao }, ip),
      () =>
        moverEdificacao(
          e.ator,
          fora,
          { unidadeId: filial, versao: versaoDeFora },
          ip,
        ),
      () => arquivarEdificacao(e.ator, id, true, ip),
      () => arquivarLocal(e.ator, terreo.id, true, ip),
      () => novoLocal(e.ator, id, ["x"]),
    ];
    for (const operacao of tentativas) {
      expect(await recusa(operacao)).toBe(
        "Esta unidade está arquivada. Reative antes.",
      );
    }
  });

  it("a permissão avulsa no prédio também vai junto", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const id = await predio(e.ator, e.matriz);
    const cargos = await listarCargos(e.ator);
    const brigadista = cargos.find((c) => c.nome === "Brigadista")?.id ?? "";
    const ator = await pessoa(e.ator, brigadista, e.matriz, id);
    await comContexto(e.ator, (tx) =>
      tx.insert(permissaoAvulsa).values({
        organizacaoId: e.ator.organizacaoId,
        membroId: ator.membroId,
        permissao: "empresa.estrutura",
        unidadeId: e.matriz,
        edificacaoId: id,
      }),
    );
    const versao = await versaoDoPredio(e.ator, id);
    const dados = { unidadeId: filial, versao };
    // Tudo o que a pessoa tem é do prédio: nada muda para ela.
    const feito = await moverEdificacao(e.ator, id, dados, ip);
    expect(feito.confirmar).toBeUndefined();
    const depois = await atorDe(ator.usuarioId);
    expect(depois.concessoes).toContainEqual({
      permissao: "empresa.estrutura",
      unidadeId: filial,
      edificacaoId: id,
    });
    expect(depois.concessoes.every((c) => c.unidadeId === filial)).toBe(true);
    expect(await estruturaPronta(depois)).toBe(true);
  });
});

describe("tetos, alcance e arquivado", () => {
  const versaoDoPredio = async (ator: Ator, id: string) =>
    (await arvoreDaEdificacao(ator, id))?.edificacao.versao ?? "";

  const darCargo = (
    dono: Ator,
    membroId: string,
    cargoId: string,
    unidadeId: string,
  ) =>
    comContexto(dono, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId: dono.organizacaoId,
        membroId,
        cargoId,
        unidadeId,
      }),
    );

  it("mover que muda acesso é de quem cuida da empresa; nomes, de quem vê a equipe", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const id = await predio(e.ator, e.matriz);
    const zelador = await cargoQueCuida(e.ator);
    const dasDuas = await pessoa(e.ator, zelador, e.matriz);
    await darCargo(e.ator, dasDuas.membroId, zelador, filial);
    const cargos = await listarCargos(e.ator);
    const brigadista = cargos.find((c) => c.nome === "Brigadista")?.id ?? "";
    const outra = await pessoa(e.ator, brigadista, e.matriz);
    const daEmpresa = await pessoa(e.ator, zelador);
    const dados = {
      unidadeId: filial,
      versao: await versaoDoPredio(e.ator, id),
    };

    const duas = await atorDe(dasDuas.usuarioId);
    expect(await recusa(() => moverEdificacao(duas, id, dados, ip))).toMatch(
      "empresa inteira",
    );

    const semNomes = await moverEdificacao(daEmpresa, id, dados, ip);
    expect(semNomes.confirmar).toMatchObject({
      quantosPerdem: 1,
      quantosGanham: 0,
      perdem: [],
      ganham: [],
    });
    const comNomes = await moverEdificacao(e.ator, id, dados, ip);
    expect(comNomes.confirmar?.perdem).toHaveLength(1);

    // Muda o que a pessoa perde, não quem: o sim antigo não vale mais.
    await comContexto(e.ator, (tx) =>
      tx.insert(permissaoAvulsa).values({
        organizacaoId: e.ator.organizacaoId,
        membroId: outra.membroId,
        permissao: "brigada.mural",
        unidadeId: e.matriz,
      }),
    );
    const confirmacao = comNomes.confirmar?.confirmacao;
    const denovo = await moverEdificacao(
      e.ator,
      id,
      { ...dados, confirmacao },
      ip,
    );
    expect(denovo.confirmar?.confirmacao).not.toBe(confirmacao);
    await moverEdificacao(
      e.ator,
      id,
      { ...dados, confirmacao: denovo.confirmar?.confirmacao },
      ip,
    );
    const [registro] = await comContexto(e.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "edificacao.movida")),
    );
    expect(registro.dados).toMatchObject({
      perderamAlcance: [outra.membroId],
      ganharamAlcance: [],
    });
  });

  it("arquivado só aparece para quem pode mexer, peça quem pedir", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz);
    const cargos = await listarCargos(e.ator);
    const brigadista = await pessoa(
      e.ator,
      cargos.find((c) => c.nome === "Brigadista")?.id ?? "",
      e.matriz,
    );
    const terreo = await no(e.ator, id, "Térreo");
    await arquivarLocal(e.ator, terreo.id, true, ip);
    expect(desenho(await locaisDe(brigadista, id, true))).toBe("1º andar");
    expect(desenho(await locaisDe(e.ator, id, true))).toBe("Térreo,1º andar");
    await arquivarEdificacao(e.ator, id, true, ip);
    const [u] = await estruturaDaEmpresa(brigadista, { arquivados: true });
    expect(u.edificacoes).toEqual([]);
    expect(await arvoreDaEdificacao(brigadista, id)).toBeNull();
    expect(await arvoreDaEdificacao(e.ator, id)).not.toBeNull();
  });

  it("quem não cuida de lugar nenhum é recusado antes de a lista ser lida", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz);
    const cargos = await listarCargos(e.ator);
    const brigadista = await pessoa(
      e.ator,
      cargos.find((c) => c.nome === "Brigadista")?.id ?? "",
      e.matriz,
    );
    const enorme = Array.from({ length: 100_000 }, (_, i) => `${i}`);
    expect(await recusa(() => novoLocal(brigadista, id, enorme))).toMatch(
      "permissão",
    );
    expect(await recusa(() => novoLocal(e.ator, id, enorme))).toBe(
      "São no máximo 100 por vez.",
    );
  });

  it("há teto de locais, edificações e unidades", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz, "Um", ["Térreo"]);
    const { organizacaoId } = e.ator;
    const encher = (edificacaoId: string, quantos: number) =>
      comContexto(e.ator, (tx) =>
        tx.insert(local).values(
          Array.from({ length: quantos }, (_, i) => ({
            organizacaoId,
            edificacaoId,
            nome: `L${i}`,
            tipo: "setor" as const,
          })),
        ),
      );
    await encher(id, 1999);
    expect(await recusa(() => novoLocal(e.ator, id, ["Mais um"]))).toMatch(
      "até 2.000 locais",
    );

    const predios = await comContexto(e.ator, (tx) =>
      tx
        .insert(edificacao)
        .values(
          Array.from({ length: 499 }, (_, i) => ({
            organizacaoId,
            unidadeId: e.matriz,
            nome: `E${i}`,
          })),
        )
        .returning({ id: edificacao.id }),
    );
    expect(await recusa(() => predio(e.ator, e.matriz, "Demais"))).toMatch(
      "até 500 edificações",
    );
    for (const p of predios.slice(0, 9)) await encher(p.id, 2000);
    expect(
      await recusa(() => novoLocal(e.ator, predios[9].id, ["Mais um"])),
    ).toMatch("até 20.000 locais");

    await comContexto(e.ator, (tx) =>
      tx.insert(unidade).values(
        Array.from({ length: 99 }, (_, i) => ({
          organizacaoId,
          nome: `U${i}`,
        })),
      ),
    );
    expect(await recusa(() => criarUnidade(e.ator, "Demais", ip))).toMatch(
      "até 100 unidades",
    );
  }, 30_000);
});

describe("a fila da empresa", () => {
  it("quem espera demais recebe 'Tente de novo'", async () => {
    const e = await empresa();
    let soltar = () => {};
    const segurando = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    let entrou = () => {};
    const naTrava = new Promise<void>((resolve) => {
      entrou = resolve;
    });
    const outra = db.transaction(async (tx) => {
      await travarEquipe(tx, e.ator.organizacaoId);
      entrou();
      await segurando;
    });
    await naTrava;
    try {
      expect(await recusa(() => criarUnidade(e.ator, "Filial", ip))).toMatch(
        "Tente de novo",
      );
      requisicao.cookie = e.cookie;
      expect(
        await acoes.criarUnidade({}, formulario({ nome: "Filial" })),
      ).toMatchObject({ erro: expect.stringContaining("Tente de novo") });
    } finally {
      soltar();
      await outra;
    }
    expect(await recusa(() => criarUnidade(e.ator, "Filial", ip))).toBe(
      "passou",
    );
  }, 60_000);
});

describe("reordenar", () => {
  it("grava e registra só o que mudou de lugar", async () => {
    const e = await empresa();
    const id = await predio(e.ator, e.matriz, "Prédio", ["A", "B", "C"]);
    const [a, b, c] = (await locaisDe(e.ator, id)).map((l) => l.id);
    const reordenar = (ids: string[]) =>
      reordenarLocais(e.ator, { edificacaoId: id, ids }, ip);
    const registros = () =>
      comContexto(e.ator, (tx) =>
        tx
          .select()
          .from(auditoria)
          .where(eq(auditoria.acao, "local.reordenados")),
      );
    await reordenar([a, b, c]);
    expect(await registros()).toEqual([]);
    await reordenar([a, c, b]);
    expect(desenho(await locaisDe(e.ator, id))).toBe("A,C,B");
    expect((await registros())[0].dados).toEqual({ ids: [c, b] });
  });

  it("a lista conta no banco o mesmo que a árvore", async () => {
    const e = await empresa();
    const id = await predio(
      e.ator,
      e.matriz,
      "Prédio",
      ["Térreo", "1º andar"],
      ["Copa", "Sala"],
    );
    const terreo = await no(e.ator, id, "Térreo");
    await arquivarLocal(e.ator, terreo.id, true, ip);
    const totais = { pavimentos: 1, setoresEAreas: 2 };
    const [u] = await estruturaDaEmpresa(e.ator, { arquivados: true });
    expect(u.edificacoes[0].totais).toEqual(totais);
    expect((await arvoreDaEdificacao(e.ator, id))?.edificacao.totais).toEqual(
      totais,
    );
  });
});

describe("alcance", () => {
  it("cada um vê e mexe só no que o alcance cobre", async () => {
    const e = await empresa();
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const um = await predio(e.ator, e.matriz, "Um");
    const dois = await predio(e.ator, e.matriz, "Dois");
    const tres = await predio(e.ator, filial, "Três");
    const cargoId = await cargoQueCuida(e.ator);
    const daUnidade = await pessoa(e.ator, cargoId, e.matriz);
    const doPredio = await pessoa(e.ator, cargoId, e.matriz, um);
    const cargos = await listarCargos(e.ator);
    const brigadista = await pessoa(
      e.ator,
      cargos.find((c) => c.nome === "Brigadista")?.id ?? "",
      e.matriz,
      dois,
    );

    const ver = async (ator: Ator) =>
      (await estruturaDaEmpresa(ator)).map((u) => [
        u.nome,
        u.podeEditar,
        u.edificacoes.map((x) => `${x.nome}:${x.podeEditar}`).join(),
      ]);
    expect(await ver(daUnidade)).toEqual([
      ["Matriz", true, "Um:true,Dois:true"],
    ]);
    expect(await ver(doPredio)).toEqual([["Matriz", false, "Um:true"]]);
    expect(await ver(brigadista)).toEqual([["Matriz", false, "Dois:false"]]);
    expect(await arvoreDaEdificacao(doPredio, dois)).toBeNull();
    expect(await estruturaPronta(brigadista)).toBe(true);
    // Há locais na empresa, mas não no que esta pessoa alcança.
    const vazia = (await criarUnidade(e.ator, "Vazia", ip)).id;
    const semNada = await pessoa(e.ator, cargoId, vazia);
    expect(await estruturaPronta(semNada)).toBe(false);

    // Escrita: quem cuida de um prédio faz tudo dentro dele, e só.
    expect(await recusa(() => novoLocal(doPredio, um, ["A"]))).toBe("passou");
    const semPermissao = [
      () => novoLocal(doPredio, dois, ["B"]),
      () => arquivarEdificacao(doPredio, dois, true, ip),
      () => predio(doPredio, e.matriz, "Novo"),
      () =>
        reordenarEdificacoes(doPredio, { unidadeId: e.matriz, ids: [] }, ip),
      () => predio(daUnidade, filial, "Novo"),
      () => novoLocal(daUnidade, tres, ["B"]),
      () => criarUnidade(daUnidade, "Terceira", ip),
      () => arquivarUnidade(daUnidade, e.matriz, true, ip),
      () => reordenarUnidades(daUnidade, [e.matriz], ip),
      () => novoLocal(brigadista, dois, ["B"]),
    ];
    for (const operacao of semPermissao) {
      expect(await recusa(operacao)).toMatch("permissão");
    }
    expect(await recusa(() => predio(daUnidade, e.matriz, "Quatro"))).toBe(
      "passou",
    );

    // O alcance vale também para quem chega pelo id.
    const alheio = await no(e.ator, dois, "Térreo");
    const { versao } = alheio;
    const porId = [
      () =>
        editarLocal(
          doPredio,
          alheio.id,
          { nome: "x", tipo: "setor", versao },
          ip,
        ),
      () => moverLocal(doPredio, alheio.id, { paiId: null, versao }, ip),
      () => arquivarLocal(doPredio, alheio.id, true, ip),
      () =>
        reordenarLocais(doPredio, { edificacaoId: dois, ids: [alheio.id] }, ip),
      () => renomearEdificacao(doPredio, dois, { nome: "xx", versao }, ip),
      () => renomearUnidade(doPredio, e.matriz, { nome: "xx", versao }, ip),
    ];
    for (const operacao of porId) {
      expect(await recusa(operacao)).toMatch("permissão");
    }
  });
});

describe("Chefe de brigada de fábrica", () => {
  it("nasce podendo montar a estrutura, e um chefe pode criar outro", async () => {
    const e = await empresa();
    const cargos = await listarCargos(e.ator);
    const cargo = cargos.find((c) => c.nome === "Chefe de brigada");
    expect(cargo?.permissoes).toContain("empresa.estrutura");
    const chefe = await pessoa(e.ator, cargo?.id ?? "");
    const id = await predio(chefe, e.matriz);
    expect(await recusa(() => novoLocal(chefe, id, ["Copa"]))).toBe("passou");
    // "Ninguém concede o que não tem" continua valendo para ela.
    expect(
      podeConceder(chefe, "empresa.estrutura", {
        unidadeId: null,
        edificacaoId: null,
      }),
    ).toBe(true);
    const brigadista = await pessoa(
      e.ator,
      cargos.find((c) => c.nome === "Brigadista")?.id ?? "",
    );
    expect(
      podeConceder(brigadista, "empresa.estrutura", {
        unidadeId: null,
        edificacaoId: null,
      }),
    ).toBe(false);
  });
});

describe("isolamento entre empresas", () => {
  it("B não vê nem mexe em nada de A", async () => {
    const a = await empresa();
    const b = await empresa();
    const id = await predio(a.ator, a.matriz);
    const terreo = await no(a.ator, id, "Térreo");
    const meu = await predio(b.ator, b.matriz);
    const versao = terreo.versao;

    expect(await arvoreDaEdificacao(b.ator, id)).toBeNull();
    expect(JSON.stringify(await estruturaDaEmpresa(b.ator))).not.toContain(
      terreo.id,
    );
    const tentativas = [
      () => predio(b.ator, a.matriz, "Invasão"),
      () => renomearUnidade(b.ator, a.matriz, { nome: "xx", versao }, ip),
      () => arquivarUnidade(b.ator, a.matriz, true, ip),
      () => renomearEdificacao(b.ator, id, { nome: "xx", versao }, ip),
      async () =>
        moverEdificacao(
          b.ator,
          meu,
          {
            unidadeId: a.matriz,
            versao:
              (await arvoreDaEdificacao(b.ator, meu))?.edificacao.versao ?? "",
          },
          ip,
        ),
      () => arquivarEdificacao(b.ator, id, true, ip),
      () => novoLocal(b.ator, id, ["x"]),
      () => novoLocal(b.ator, meu, ["x"], terreo.id),
      () => arquivarLocal(b.ator, terreo.id, true, ip),
      () => moverLocal(b.ator, terreo.id, { paiId: null, versao }, ip),
      () =>
        editarLocal(
          b.ator,
          terreo.id,
          { nome: "x", tipo: "setor", versao },
          ip,
        ),
      () => reordenarLocais(b.ator, { edificacaoId: id, ids: [terreo.id] }, ip),
    ];
    for (const operacao of tentativas) {
      expect(await recusa(operacao)).toMatch(/não está mais disponível/);
    }
    expect(desenho(await locaisDe(a.ator, id))).toBe("Térreo,1º andar");
  });

  it("toda tabela com organizacao_id tem isolamento forçado", async () => {
    const { rows } = await db.execute(sql`
      select c.relname
        from pg_class c
        join pg_attribute a on a.attrelid = c.oid and a.attname = 'organizacao_id'
       where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
         and not (c.relrowsecurity and c.relforcerowsecurity
                  and exists (select 1 from pg_policy p where p.polrelid = c.oid))`);
    expect(rows).toEqual([]);
  });
});

describe("ações", () => {
  it("criar o prédio e adicionar locais, com os recados", async () => {
    const e = await empresa();
    requisicao.cookie = e.cookie;
    const nova = await acoes.criarEdificacao(
      {},
      formulario({
        unidadeId: e.matriz,
        nome: "Sede",
        pavimentos: ["Térreo", "1º andar"],
        setores: "Corredor\nCopa\n",
      }),
    );
    expect(nova.aviso).toBe("Sede criado com 2 pavimentos.");
    const id = nova.ids?.[0] ?? "";
    const terreo = await no(e.ator, id, "Térreo");
    const r = await acoes.criarLocais(
      {},
      formulario({
        edificacaoId: id,
        paiId: terreo.id,
        tipo: "area",
        nomes: "Pátio\r\n\r\nDoca",
      }),
    );
    expect(r.aviso).toBe("2 locais adicionados em Térreo.");
    expect(
      await acoes.criarLocais(
        {},
        formulario({ edificacaoId: id, tipo: "sala", nomes: "x" }),
      ),
    ).toMatchObject({ campos: { tipo: "Escolha o tipo do local." } });
    expect(
      await acoes.arquivarLocal({}, formulario({ id: terreo.id })),
    ).toEqual({
      aviso: "Térreo arquivado.",
    });
  });

  it("o prédio sem pavimento, ou com um repetido, volta no campo certo", async () => {
    const e = await empresa();
    requisicao.cookie = e.cookie;
    const criar = (pavimentos: string[]) =>
      acoes.criarEdificacao(
        {},
        formulario({ unidadeId: e.matriz, nome: "Sede", pavimentos }),
      );
    expect(await criar([])).toMatchObject({
      campos: { pavimentos: "Marque pelo menos um pavimento." },
    });
    expect(await criar(["Térreo", "terreo"])).toMatchObject({
      campos: { pavimentos: "terreo aparece duas vezes." },
    });
  });

  it("mover o prédio pede o sim, e cada ação deixa registro", async () => {
    const e = await empresa();
    requisicao.cookie = e.cookie;
    const filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    const id = await predio(e.ator, e.matriz);
    await pessoa(e.ator, await cargoQueCuida(e.ator), filial);
    const versaoDoPredio = async () =>
      (await arvoreDaEdificacao(e.ator, id))?.edificacao.versao ?? "";
    const mover = async (confirmacao = "") =>
      acoes.moverEdificacao(
        {},
        formulario({
          id,
          unidadeId: filial,
          versao: await versaoDoPredio(),
          confirmacao,
        }),
      );
    const aviso = await mover();
    expect(aviso.confirmar?.ganham).toHaveLength(1);
    const feito = await mover(aviso.confirmar?.confirmacao);
    expect(feito).toEqual({ aviso: "Prédio agora está em Filial." });

    const terreo = await no(e.ator, id, "Térreo");
    const andar = await no(e.ator, id, "1º andar");
    await editarLocal(
      e.ator,
      terreo.id,
      { nome: "Recepção", tipo: "setor", versao: terreo.versao },
      ip,
    );
    await moverLocal(
      e.ator,
      andar.id,
      { paiId: terreo.id, versao: andar.versao },
      ip,
    );
    const [solto] = (await novoLocal(e.ator, id, ["Solto"])).ids;
    // Reordenar sem mudar nada não deixa registro: a ordem tem de mudar.
    await reordenarLocais(e.ator, { edificacaoId: id, ids: [solto] }, ip);
    await arquivarLocal(e.ator, andar.id, true, ip);
    await arquivarLocal(e.ator, andar.id, false, ip);
    await renomearEdificacao(
      e.ator,
      id,
      { nome: "Sede", versao: await versaoDoPredio() },
      ip,
    );
    const anexo = await predio(e.ator, filial, "Anexo");
    await reordenarEdificacoes(e.ator, { unidadeId: filial, ids: [anexo] }, ip);
    await arquivarEdificacao(e.ator, id, true, ip);
    await arquivarEdificacao(e.ator, id, false, ip);
    const [matriz] = await estruturaDaEmpresa(e.ator);
    await renomearUnidade(
      e.ator,
      matriz.id,
      { nome: "Central", versao: matriz.versao },
      ip,
    );
    await reordenarUnidades(e.ator, [filial, e.matriz], ip);
    await arquivarUnidade(e.ator, e.matriz, true, ip);
    await arquivarUnidade(e.ator, e.matriz, false, ip);

    const registros = await comContexto(e.ator, (tx) =>
      tx.select().from(auditoria),
    );
    const acoesFeitas = new Set(registros.map((r) => r.acao));
    const esperadas = [
      "unidade.criada",
      "unidade.renomeada",
      "unidade.reordenadas",
      "unidade.arquivada",
      "unidade.reativada",
      "edificacao.criada",
      "edificacao.renomeada",
      "edificacao.movida",
      "edificacao.reordenadas",
      "edificacao.arquivada",
      "edificacao.reativada",
      "local.criados",
      "local.editado",
      "local.movido",
      "local.reordenados",
      "local.arquivado",
      "local.reativado",
    ];
    expect(esperadas.filter((a) => !acoesFeitas.has(a))).toEqual([]);
  });
});
