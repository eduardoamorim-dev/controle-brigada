import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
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
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import {
  type FiltrosDePessoas,
  listarPessoas,
  PESSOAS_POR_PAGINA,
} from "@/modulos/organizacoes/lista-de-pessoas";
import { suspenderPessoa } from "@/modulos/organizacoes/pessoas";
import { AcessoNegado, type Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { brigadaPorLugar } from "./consulta";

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
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem acesso");
  return contexto.ator;
}

const em = <T>(ator: Ator, fn: Parameters<typeof comContexto<T>>[1]) =>
  comContexto(contextoDe(ator), fn);

type Onde = { unidadeId: string | null; edificacaoId: string | null };

/** Empresa com a Matriz (prédios P1 e P2), uma Filial e dois cargos. */
async function empresa() {
  ip = ipAleatorio();
  const dona = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(dona.id);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Brigada por lugar",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(dona.id);
  await em(ator, (tx) =>
    tx.execute(
      sql`update membro set nome = 'Dona' where id = ${ator.membroId}`,
    ),
  );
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
  const cargo = async (nome: string, permissoes: string[]) =>
    (await criarCargo(ator, { nome, descricao: "", permissoes }, ip)).id;
  return {
    ator,
    matriz,
    filial,
    p1,
    p2,
    simples: await cargo("Apoio", ["equipamentos.ver"]),
    ve: await cargo("Vigia", ["brigada.ver"]),
    EMPRESA: { unidadeId: null, edificacaoId: null } as Onde,
    MATRIZ: { unidadeId: matriz, edificacaoId: null } as Onde,
    FILIAL: { unidadeId: filial, edificacaoId: null } as Onde,
    P1: { unidadeId: matriz, edificacaoId: p1 } as Onde,
    P2: { unidadeId: matriz, edificacaoId: p2 } as Onde,
  };
}
type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com um cargo dado num lugar. */
async function pessoa(e: Empresa, nome: string, cargoId: string, onde: Onde) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  await em(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id, nome })
      .returning();
    await tx
      .insert(atribuicaoCargo)
      .values({ organizacaoId, membroId: m.id, cargoId, ...onde });
  });
  return atorDe(conta.id);
}

/** A árvore como texto: "lugar: pessoas (cargo n, cargo n)". */
async function arvore(quem: Ator) {
  const { nos } = await brigadaPorLugar(quem);
  return nos.map(
    (n) =>
      `${n.nome ?? "Empresa"}: ${n.pessoas} (${n.cargos
        .map((c) => `${c.nome} ${c.pessoas}`)
        .join(", ")})`,
  );
}

/** O recorte exato de lugar da tela de Pessoas. */
function recorte(onde: Onde): FiltrosDePessoas {
  const lugar = onde.edificacaoId
    ? "predio"
    : onde.unidadeId
      ? "unidade"
      : "empresa";
  return {
    lugar,
    unidadeId: onde.unidadeId ?? undefined,
    edificacaoId: onde.edificacaoId ?? undefined,
  };
}

/** Os nomes de um lugar, com os cargos dados exatamente ali. */
async function nomes(
  quem: Ator,
  onde: Onde,
  mais: FiltrosDePessoas = {},
): Promise<string[]> {
  const r = await listarPessoas(quem, { ...recorte(onde), ...mais });
  return r.itens.map((p) => {
    const ali = p.cargos
      .filter(
        (c) =>
          (c.edificacaoId ?? null) === onde.edificacaoId &&
          (onde.edificacaoId !== null ||
            (c.unidadeId ?? null) === onde.unidadeId),
      )
      .map((c) => c.nome)
      .sort();
    return `${p.nome} (${ali.join(", ")})`;
  });
}

let e: Empresa;
let ana: Ator;
let vigiaP1: Ator;
let vigiaMatriz: Ator;
let vigiaGeral: Ator;

beforeAll(async () => {
  e = await empresa();
  ana = await pessoa(e, "Ana", e.simples, e.P1);
  await pessoa(e, "Bia", e.simples, e.P2);
  await pessoa(e, "Caio", e.simples, e.FILIAL);
  await pessoa(e, "Davi", e.simples, e.MATRIZ);
  await pessoa(e, "Eva", e.simples, e.EMPRESA);
  vigiaP1 = await pessoa(e, "Vera do P1", e.ve, e.P1);
  vigiaMatriz = await pessoa(e, "Vito da Matriz", e.ve, e.MATRIZ);
  vigiaGeral = await pessoa(e, "Vânia Geral", e.ve, e.EMPRESA);
}, 120_000);

describe("a árvore", () => {
  it("quem vê a brigada da empresa vê todos os lugares, com as contas", async () => {
    const tudo = [
      "Empresa: 3 (Apoio 1, Master 1, Vigia 1)",
      "Filial: 1 (Apoio 1)",
      "Matriz: 2 (Apoio 1, Vigia 1)",
      "P1: 2 (Apoio 1, Vigia 1)",
      "P2: 1 (Apoio 1)",
    ];
    expect(await arvore(e.ator)).toEqual(tudo);
    expect(await arvore(vigiaGeral)).toEqual(tudo);
    expect((await brigadaPorLugar(vigiaGeral)).veOutrasPessoas).toBe(true);
  });

  it("de um prédio: o prédio, e o que vale nele (unidade toda e empresa)", async () => {
    expect(await arvore(vigiaP1)).toEqual([
      "Empresa: 3 (Apoio 1, Master 1, Vigia 1)",
      "Matriz: 2 (Apoio 1, Vigia 1)",
      "P1: 2 (Apoio 1, Vigia 1)",
    ]);
  });

  it("de uma unidade: ela, os prédios dela e a empresa; a outra unidade, não", async () => {
    expect(await arvore(vigiaMatriz)).toEqual([
      "Empresa: 3 (Apoio 1, Master 1, Vigia 1)",
      "Matriz: 2 (Apoio 1, Vigia 1)",
      "P1: 2 (Apoio 1, Vigia 1)",
      "P2: 1 (Apoio 1)",
    ]);
  });

  it("sem ver a brigada: só os próprios cargos, e a conta é só dela", async () => {
    expect(await arvore(ana)).toEqual(["P1: 1 (Apoio 1)"]);
    expect((await brigadaPorLugar(ana)).veOutrasPessoas).toBe(false);
    // E não abre a lista de Pessoas: a dela é a ficha no Perfil.
    await expect(listarPessoas(ana, recorte(e.P1))).rejects.toThrow(
      AcessoNegado,
    );
  });
});

describe("as pessoas de um lugar, na lista de Pessoas", () => {
  it("vêm pelo nome, só as que têm cargo dado ali", async () => {
    expect(await nomes(e.ator, e.P1)).toEqual([
      "Ana (Apoio)",
      "Vera do P1 (Vigia)",
    ]);
    expect(await nomes(e.ator, e.EMPRESA)).toEqual([
      "Dona (Master)",
      "Eva (Apoio)",
      "Vânia Geral (Vigia)",
    ]);
    expect(await nomes(vigiaP1, e.MATRIZ)).toEqual([
      "Davi (Apoio)",
      "Vito da Matriz (Vigia)",
    ]);
    const r = await listarPessoas(vigiaP1, recorte(e.P1));
    expect([r.total, r.temMais]).toEqual([2, false]);
    expect(r.itens.map((p) => [p.nome, p.situacao])).toEqual([
      ["Ana", "ativo"],
      ["Vera do P1", "ativo"],
    ]);
  });

  it("lugar que a pessoa não vê, que não existe e de outra empresa não trazem ninguém", async () => {
    const outra = await empresa();
    const inventado = randomUUID();
    const lugares: Onde[] = [
      e.P2,
      e.FILIAL,
      { unidadeId: inventado, edificacaoId: null },
      { unidadeId: e.matriz, edificacaoId: inventado },
      outra.MATRIZ,
      outra.P1,
    ];
    for (const lugar of lugares) {
      expect(await nomes(vigiaP1, lugar), JSON.stringify(lugar)).toEqual([]);
    }
    for (const lugar of lugares.slice(2)) {
      expect(await nomes(e.ator, lugar), JSON.stringify(lugar)).toEqual([]);
    }
    // Par inventado (prédio de verdade na unidade errada): a lista olha só o
    // prédio, e dá o que a pessoa já vê nele, nada além.
    expect(
      await nomes(vigiaP1, { unidadeId: e.filial, edificacaoId: e.p1 }),
    ).toEqual(await nomes(vigiaP1, e.P1));
    // Id torto não chega no banco: o filtro não vale, e a lista é a de sempre.
    expect(
      await listarPessoas(vigiaP1, {
        lugar: "predio",
        unidadeId: "matriz",
        edificacaoId: "p1",
        cargoId: "apoio",
      }),
    ).toEqual(await listarPessoas(vigiaP1));
    // A outra empresa não vê nada desta, nem na árvore.
    expect(await nomes(outra.ator, e.P1)).toEqual([]);
    expect((await arvore(outra.ator)).join()).toBe("Empresa: 1 (Master 1)");
  });

  it("lugar que a pessoa alcança e está vazio responde vazio", async () => {
    const { id: vazio } = await criarEdificacao(
      e.ator,
      { unidadeId: e.matriz, nome: "Vazio", pavimentos: ["Térreo"] },
      ip,
    );
    const la = { unidadeId: e.matriz, edificacaoId: vazio };
    expect(await nomes(vigiaMatriz, la)).toEqual([]);
    expect(await nomes(vigiaP1, la)).toEqual([]);
    expect((await arvore(vigiaMatriz)).join()).not.toContain("Vazio");
  });

  it("a busca e o filtro de cargo só acham quem a pessoa já vê", async () => {
    expect(await nomes(e.ator, e.P1, { busca: "vera" })).toEqual([
      "Vera do P1 (Vigia)",
    ]);
    // A Bia é do P2, que a Vera não vê: nem a busca nem o cargo a entregam.
    expect(await nomes(vigiaP1, e.P2, { busca: "bia" })).toEqual([]);
    expect((await listarPessoas(vigiaP1, { busca: "bia" })).itens).toEqual([]);
    expect(await nomes(vigiaP1, e.P2, { cargoId: e.simples })).toEqual([]);
    expect(await nomes(e.ator, e.P1, { cargoId: e.ve })).toEqual([
      "Vera do P1 (Vigia)",
    ]);
    // Sinal sai da busca, e busca de uma letra não filtra.
    for (const busca of ["%%", "__", "a"]) {
      expect(await nomes(e.ator, e.P1, { busca })).toHaveLength(2);
    }
    // Cargo de outra empresa ou inventado: vazio, como cargo sem ninguém.
    expect(await nomes(e.ator, e.P1, { cargoId: randomUUID() })).toEqual([]);
  });

  it("dois cargos no mesmo lugar: uma linha e uma pessoa na conta", async () => {
    const f = await empresa();
    const duda = await pessoa(f, "Duda", f.simples, f.P1);
    await em(f.ator, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId: f.ator.organizacaoId,
        membroId: duda.membroId,
        cargoId: f.ve,
        ...f.P1,
      }),
    );
    expect(await arvore(f.ator)).toEqual([
      "Empresa: 1 (Master 1)",
      "P1: 1 (Apoio 1, Vigia 1)",
    ]);
    expect(await nomes(f.ator, f.P1)).toEqual(["Duda (Apoio, Vigia)"]);
    // Suspensa aparece, marcada; prédio arquivado também.
    await suspenderPessoa(f.ator, duda.membroId, ip);
    await arquivarEdificacao(f.ator, f.p1, true, ip);
    const [, noP1] = (await brigadaPorLugar(f.ator)).nos;
    expect([noP1.nome, noP1.arquivado, noP1.tipo]).toEqual([
      "P1",
      true,
      "edificacao",
    ]);
    expect(
      (await listarPessoas(f.ator, recorte(f.P1))).itens.map((p) => p.situacao),
    ).toEqual(["suspenso"]);
  });
});

describe("árvore cortada", () => {
  it("diz que cortou e marca os lugares com a lista de cargos incompleta", async () => {
    // O teto de verdade é 2.000 linhas; aqui ele desce para 3.
    vi.resetModules();
    vi.doMock("./regras", async (original) => ({
      ...(await original<typeof import("./regras")>()),
      LINHAS_DA_ARVORE: 3,
    }));
    const { brigadaPorLugar: comTetoBaixo } = await import("./consulta");
    vi.doUnmock("./regras");
    const r = await comTetoBaixo(e.ator);
    expect(r.cortado).toBe(true);
    // A leitura anda empresa, unidades, prédios: os 3 cargos da empresa cabem,
    // e do quarto lugar em diante a lista não foi lida.
    const marcas = r.nos.map((n) => [
      n.nome ?? "Empresa",
      n.cargos.length,
      n.cargosIncompletos,
    ]);
    expect(marcas.filter(([, , incompleto]) => !incompleto)).toEqual([
      ["Empresa", 3, false],
    ]);
    expect(marcas.filter(([, , incompleto]) => incompleto)).toHaveLength(
      r.nos.length - 1,
    );
    expect(marcas.filter(([, cargos]) => cargos === 0).length).toBeGreaterThan(
      0,
    );
    expect(r.nos.every((n) => n.pessoas > 0)).toBe(true);
    // Sem corte, nenhum nó vem marcado.
    const inteira = await brigadaPorLugar(e.ator);
    expect(inteira.cortado).toBe(false);
    expect(inteira.nos.some((n) => n.cargosIncompletos)).toBe(false);
  });
});

describe("páginas e massa", () => {
  it("3.000 pessoas num prédio: devolve uma página por vez", async () => {
    const g = await empresa();
    const org = g.ator.organizacaoId;
    const prefixo = `massa-${randomUUID().slice(0, 8)}`;
    // Como dono do banco: a aplicação não cria conta por comando direto.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    try {
      await dono.query(
        `insert into "user" (id, name, email, email_verified, created_at, updated_at)
         select $1 || '-' || n, 'Conta ' || n, $1 || '-' || n || '@exemplo.test',
                true, now(), now()
           from generate_series(1, 3000) n`,
        [prefixo],
      );
      await dono.query(
        `insert into membro (organizacao_id, usuario_id, nome)
         select $2, $1 || '-' || n, 'Pessoa ' || lpad(n::text, 4, '0')
           from generate_series(1, 3000) n`,
        [prefixo, org],
      );
      await dono.query(
        `insert into atribuicao_cargo
           (organizacao_id, membro_id, cargo_id, unidade_id, edificacao_id)
         select $1, m.id, $2, $3, $4 from membro m
          where m.organizacao_id = $1 and m.nome like 'Pessoa %'`,
        [org, g.simples, g.matriz, g.p2],
      );
      await dono.query("analyze membro, atribuicao_cargo");
    } finally {
      await dono.end();
    }
    for (let n = 1; n <= 3000; n++) usuarios.push(`${prefixo}-${n}`);

    const medir = async <T>(nome: string, fn: () => Promise<T>) => {
      const t0 = performance.now();
      const r = await fn();
      console.log(
        `[organograma] ${nome}: ${Math.round(performance.now() - t0)} ms`,
      );
      return r;
    };
    const vigia = await pessoa(g, "Vigia do P2", g.ve, g.P2);
    expect(await medir("árvore de quem vê tudo", () => arvore(g.ator))).toEqual(
      ["Empresa: 1 (Master 1)", "P2: 3001 (Apoio 3000, Vigia 1)"],
    );
    await medir("árvore de quem vê um prédio", () => arvore(vigia));
    const la = recorte(g.P2);
    const p1 = await medir("página 1", () => listarPessoas(vigia, la));
    expect([p1.total, p1.temMais, p1.itens.length]).toEqual([
      3001,
      true,
      PESSOAS_POR_PAGINA,
    ]);
    expect(p1.itens[0].nome).toBe("Pessoa 0001");
    // A página da lista começa em zero.
    const ultima = await medir("página 61", () =>
      listarPessoas(vigia, { ...la, pagina: 60 }),
    );
    expect([ultima.temMais, ultima.itens.length]).toEqual([false, 1]);
    expect(ultima.itens[0].nome).toBe("Vigia do P2");
    // Além do fim: vazio, sem erro.
    const alem = await listarPessoas(vigia, { ...la, pagina: 99 });
    expect([alem.total, alem.itens, alem.temMais]).toEqual([3001, [], false]);
    // Página torta vira a primeira.
    for (const pagina of [-3, 0.5, Number.NaN]) {
      const r = await listarPessoas(vigia, { ...la, pagina });
      expect(r.itens[0].nome).toBe("Pessoa 0001");
    }
    const achada = await medir("busca", () =>
      listarPessoas(vigia, { ...la, busca: "vigia do" }),
    );
    expect(achada.itens.map((p) => p.nome)).toEqual(["Vigia do P2"]);
    // Quem não vê a brigada continua vendo só a si na árvore, e não abre a
    // lista.
    const so = await pessoa(g, "Só eu", g.simples, g.P2);
    expect(await arvore(so)).toEqual(["P2: 1 (Apoio 1)"]);
    await expect(listarPessoas(so, la)).rejects.toThrow(AcessoNegado);
  }, 120_000);
});
