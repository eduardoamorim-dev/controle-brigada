import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  brigadaPorLugar,
  type NoDaBrigada,
} from "@/modulos/organograma/consulta";
import { criarCargo } from "./cargos";
import { convidar } from "./convites";
import { type FiltrosDePessoas, listarPessoas } from "./lista-de-pessoas";
import type { Ator } from "./pode";
import { atribuicaoCargo, membro } from "./schema";
import { carregarContextoDaEmpresa, criarOrganizacao } from "./servico";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// A visão "por lugar" da Brigada conta quem tem cargo dado EXATAMENTE em cada
// lugar. Tocar num nó abre a lista de Pessoas com o recorte exato, e o número
// tem de ser o mesmo do nó, para quem vê tudo e para quem vê um prédio só.

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

async function novaEmpresa(nome: string) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: nome,
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  return { ator, unidadeId: (await estruturaDaEmpresa(ator))[0].id };
}

const novoCargo = async (dono: Ator, permissoes: string[]) =>
  (
    await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    )
  ).id;

type Onde = [cargoId: string, unidadeId?: string, edificacaoId?: string];

/** Uma pessoa ativa, com um cargo em cada lugar dado. */
async function pessoa(dono: Ator, nome: string, ...cargos: Onde[]) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id, nome })
      .returning();
    for (const [cargoId, unidadeId, edificacaoId] of cargos) {
      await tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: unidadeId ?? null,
        edificacaoId: edificacaoId ?? null,
      });
    }
  });
  return atorDe(conta.id);
}

let dono: Ator;
let matriz: string;
let filial: string;
let sede: string;
let anexo: string;
let galpao: string;
let brig: string;
let lider: string;
let chefeDaSede: Ator;
let outra: { ator: Ator; unidadeId: string };

/** O recorte exato que abre a lista de um nó da árvore. */
const recorteDe = (no: NoDaBrigada): FiltrosDePessoas => ({
  aba: "brigada",
  lugar:
    no.tipo === "empresa"
      ? "empresa"
      : no.tipo === "unidade"
        ? "unidade"
        : "predio",
  unidadeId: no.unidadeId ?? undefined,
  edificacaoId: no.edificacaoId ?? undefined,
});
const total = async (ator: Ator, filtros: FiltrosDePessoas) =>
  (await listarPessoas(ator, filtros)).total;
const nomes = async (ator: Ator, filtros: FiltrosDePessoas) =>
  (await listarPessoas(ator, filtros)).itens.map((p) => p.nome).sort();

beforeAll(async () => {
  ({ ator: dono, unidadeId: matriz } = await novaEmpresa("Lugar A"));
  const predio = async (unidadeId: string, nome: string) =>
    (
      await criarEdificacao(
        dono,
        { unidadeId, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  sede = await predio(matriz, "Sede");
  anexo = await predio(matriz, "Anexo");
  ({ id: filial } = await criarUnidade(dono, "Filial", ip));
  galpao = await predio(filial, "Galpão");
  brig = await novoCargo(dono, ["rondas.inspecionar"]);
  lider = await novoCargo(dono, ["rondas.ver"]);

  // Empresa inteira: o dono (Master) e mais uma pessoa.
  await pessoa(dono, "Eva da Empresa", [brig]);
  // Na Matriz em si: duas, uma delas com dois cargos ali (conta uma vez).
  await pessoa(dono, "Mara da Matriz", [brig, matriz]);
  await pessoa(dono, "Milo da Matriz", [brig, matriz], [lider, matriz]);
  // Na Sede: três, uma suspensa; uma delas também tem cargo na Matriz em si.
  await pessoa(dono, "Sara da Sede", [brig, matriz, sede]);
  await pessoa(
    dono,
    "Saulo Sede e Matriz",
    [lider, matriz, sede],
    [brig, matriz],
  );
  const suspensa = await pessoa(dono, "Sueli Suspensa", [brig, matriz, sede]);
  // No Anexo, na Filial em si e no Galpão.
  await pessoa(dono, "Ari do Anexo", [brig, matriz, anexo]);
  await pessoa(dono, "Fábio da Filial", [lider, filial]);
  await pessoa(dono, "Gil do Galpão", [brig, filial, galpao]);
  // Sem cargo, e um convite com cargo na Sede: nenhum dos dois é da brigada.
  await comContexto(dono, async (tx) => {
    const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
    usuarios.push(conta.id);
    await tx.insert(membro).values({
      organizacaoId: dono.organizacaoId,
      usuarioId: conta.id,
      nome: "Nilo Sem Cargo",
    });
  });
  await convidar(
    dono,
    {
      nome: "Convidada da Sede",
      email: emailAleatorio(),
      cargoId: brig,
      edificacaoId: sede,
    },
    ip,
  );
  await aguardarEnvios();
  const banco = new Client({ connectionString: urlDoDono() });
  await banco.connect();
  try {
    await banco.query(
      "update membro set situacao = 'suspenso', situacao_anterior = 'ativo' where id = $1",
      [suspensa.membroId],
    );
  } finally {
    await banco.end();
  }
  // Vê a brigada só da Sede.
  chefeDaSede = await pessoa(dono, "Chefe da Sede", [
    await novoCargo(dono, ["brigada.ver"]),
    matriz,
    sede,
  ]);
  outra = await novaEmpresa("Lugar B");
}, 240_000);

describe("listarPessoas, o recorte exato de lugar", () => {
  it("a árvore do Master tem os seis lugares, com os números esperados", async () => {
    const { nos, cortado } = await brigadaPorLugar(dono);
    expect(cortado).toBe(false);
    expect(
      nos
        .map((n) => [n.tipo, n.nome, n.pessoas])
        .sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    ).toEqual(
      [
        ["empresa", null, 2],
        ["unidade", "Matriz", 3],
        ["edificacao", "Sede", 4],
        ["edificacao", "Anexo", 1],
        ["unidade", "Filial", 1],
        ["edificacao", "Galpão", 1],
      ].sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    );
  });

  for (const [quem, pegar, minimo] of [
    ["o Master", () => dono, 6],
    ["quem vê só um prédio", () => chefeDaSede, 3],
  ] as const) {
    it(`para ${quem}, cada nó da árvore tem o número da lista com o recorte`, async () => {
      const ator = pegar();
      const { nos } = await brigadaPorLugar(ator);
      expect(nos.length).toBeGreaterThanOrEqual(minimo);
      let cargosConferidos = 0;
      for (const no of nos) {
        const recorte = recorteDe(no);
        const lista = await listarPessoas(ator, recorte);
        expect([no.tipo, no.nome, lista.total]).toEqual([
          no.tipo,
          no.nome,
          no.pessoas,
        ]);
        // Entra na conta das abas.
        expect(lista.abas.brigada).toBe(no.pessoas);
        expect(no.cargosIncompletos).toBe(false);
        // Com o cargo junto, é aquele cargo naquele lugar.
        for (const c of no.cargos) {
          expect([
            no.nome,
            c.nome,
            await total(ator, { ...recorte, cargoId: c.id }),
          ]).toEqual([no.nome, c.nome, c.pessoas]);
          cargosConferidos++;
        }
      }
      expect(cargosConferidos).toBeGreaterThanOrEqual(minimo);
    });
  }

  it("quem vê só a Sede não recebe pelo recorte quem a árvore não lhe mostra", async () => {
    const { nos } = await brigadaPorLugar(chefeDaSede);
    // Não vê o Anexo, a Filial nem o Galpão.
    expect(nos.some((n) => n.edificacaoId === anexo)).toBe(false);
    expect(nos.some((n) => n.unidadeId === filial)).toBe(false);
    for (const recorte of [
      { lugar: "predio", edificacaoId: anexo },
      { lugar: "unidade", unidadeId: filial },
      { lugar: "predio", edificacaoId: galpao },
    ]) {
      expect(await total(chefeDaSede, recorte)).toBe(0);
    }
  });

  it("o recorte é exato: a unidade em si não leva os prédios, e a empresa é só a empresa", async () => {
    // O dono (Master) e a Eva.
    expect(await nomes(dono, { aba: "brigada", lugar: "empresa" })).toEqual([
      "Eva da Empresa",
      "Pessoa de teste",
    ]);
    expect(
      await nomes(dono, {
        aba: "brigada",
        lugar: "unidade",
        unidadeId: matriz,
      }),
    ).toEqual(["Mara da Matriz", "Milo da Matriz", "Saulo Sede e Matriz"]);
    // O prédio que vier junto não conta no recorte da unidade.
    expect(
      await total(dono, {
        aba: "brigada",
        lugar: "unidade",
        unidadeId: matriz,
        edificacaoId: anexo,
      }),
    ).toBe(3);
    // A unidade e o prédio que vierem junto não contam no da empresa.
    expect(
      await total(dono, {
        aba: "brigada",
        lugar: "empresa",
        unidadeId: filial,
        edificacaoId: galpao,
      }),
    ).toBe(2);
    // O cargo tem de ser dado ALI: Saulo é líder na Sede e brigadista na
    // Matriz; pelo líder na Matriz só vem o Milo.
    expect(
      await nomes(dono, {
        aba: "brigada",
        lugar: "unidade",
        unidadeId: matriz,
        cargoId: lider,
      }),
    ).toEqual(["Milo da Matriz"]);
    expect(
      await nomes(dono, {
        aba: "brigada",
        lugar: "predio",
        edificacaoId: sede,
        cargoId: lider,
      }),
    ).toEqual(["Saulo Sede e Matriz"]);
    // "Sem cargo" não se junta com "tem cargo ali".
    expect(await total(dono, { lugar: "empresa", cargoId: "sem" })).toBe(0);
  });

  it("sem o recorte, o filtro de lugar é o de hoje", async () => {
    const comum = { aba: "brigada", unidadeId: matriz };
    // A unidade com os prédios dela: sete pessoas, não três.
    expect(await total(dono, comum)).toBe(7);
    // Recorte torto, ou sem o lugar que pede, não muda nada.
    for (const lugar of ["", "exato", "EMPRESA", "predio", undefined]) {
      expect(await listarPessoas(dono, { ...comum, lugar })).toEqual(
        await listarPessoas(dono, comum),
      );
    }
    expect(
      await listarPessoas(dono, { aba: "brigada", lugar: "unidade" }),
    ).toEqual(await listarPessoas(dono, { aba: "brigada" }));
    // Com o cargo, o filtro de hoje continua juntando cargo e lugar soltos:
    // Saulo tem líder (na Sede) e cargo na Matriz.
    expect(await nomes(dono, { ...comum, cargoId: lider })).toEqual([
      "Milo da Matriz",
      "Saulo Sede e Matriz",
    ]);
  });

  it("lugar de outra empresa não acha ninguém", async () => {
    expect(
      await total(dono, { lugar: "unidade", unidadeId: outra.unidadeId }),
    ).toBe(0);
    expect(
      await total(outra.ator, { lugar: "unidade", unidadeId: matriz }),
    ).toBe(0);
    expect(
      await total(outra.ator, { lugar: "predio", edificacaoId: sede }),
    ).toBe(0);
    // A empresa inteira de cada uma é a de cada uma.
    expect(
      (await listarPessoas(outra.ator, { lugar: "empresa" })).itens.map(
        (p) => p.id,
      ),
    ).toEqual([outra.ator.membroId]);
  });
});

// Quem vê só parte da árvore, com gente que tem cargo em dois lugares que nem
// todos veem. É o caso que pegaria um vazamento se alguém mexesse no corte dos
// cargos: o recorte não pode servir de sonda para o lugar que a pessoa não vê.
// Empresa própria, para não mexer nos números do bloco de cima. (Casos da
// sonda da Sentinela na T-134v.)
describe("listarPessoas, o recorte exato para quem vê só parte da árvore", () => {
  let chefe: Ator;
  let aMatriz: string;
  let aFilial: string;
  let aSede: string;
  let oAnexo: string;
  let oGalpao: string;
  const atores: Record<string, Ator> = {};
  const TUDO = { porPagina: 500 };

  beforeAll(async () => {
    ({ ator: chefe, unidadeId: aMatriz } = await novaEmpresa("Lugar C"));
    const predio = async (unidadeId: string, nome: string) =>
      (
        await criarEdificacao(
          chefe,
          { unidadeId, nome, pavimentos: ["Térreo"] },
          ip,
        )
      ).id;
    aSede = await predio(aMatriz, "Sede");
    oAnexo = await predio(aMatriz, "Anexo");
    ({ id: aFilial } = await criarUnidade(chefe, "Filial", ip));
    oGalpao = await predio(aFilial, "Galpão");
    const b = await novoCargo(chefe, ["rondas.inspecionar"]);
    const l = await novoCargo(chefe, ["rondas.ver"]);
    const ver = await novoCargo(chefe, ["brigada.ver"]);
    // Uma pessoa em cada lugar.
    await pessoa(chefe, "Eva da Empresa", [b]);
    await pessoa(chefe, "Mara da Matriz", [b, aMatriz]);
    await pessoa(chefe, "Sara da Sede", [b, aMatriz, aSede]);
    await pessoa(chefe, "Ari do Anexo", [b, aMatriz, oAnexo]);
    await pessoa(chefe, "Fábio da Filial", [l, aFilial]);
    await pessoa(chefe, "Gil do Galpão", [b, aFilial, oGalpao]);
    // Gente em dois lugares que nem todos veem.
    await pessoa(
      chefe,
      "Duda Sede e Anexo",
      [b, aMatriz, aSede],
      [b, aMatriz, oAnexo],
    );
    await pessoa(chefe, "Téo Sede e Filial", [b, aMatriz, aSede], [l, aFilial]);
    await pessoa(chefe, "Quim Empresa e Galpão", [l], [b, aFilial, oGalpao]);
    // Quem olha.
    atores["o Master"] = chefe;
    atores["quem vê só a Sede"] = await pessoa(chefe, "Chefe da Sede", [
      ver,
      aMatriz,
      aSede,
    ]);
    atores["quem vê a Matriz sem a empresa"] = await pessoa(
      chefe,
      "Chefe da Matriz",
      [ver, aMatriz],
    );
    atores["quem vê só o Galpão"] = await pessoa(chefe, "Chefe do Galpão", [
      ver,
      aFilial,
      oGalpao,
    ]);
  }, 240_000);

  // O que cada um vê na árvore: [lugar, pessoas].
  const ARVORES: [string, [string, number][]][] = [
    [
      "o Master",
      [
        ["empresa", 3],
        ["Matriz", 2],
        ["Sede", 4],
        ["Anexo", 2],
        ["Filial", 2],
        ["Galpão", 3],
      ],
    ],
    // Quem vê um prédio vê também os lugares de cima: a unidade em si e a
    // empresa inteira. Já era a regra da árvore e da lista.
    [
      "quem vê só a Sede",
      [
        ["empresa", 3],
        ["Matriz", 2],
        ["Sede", 4],
      ],
    ],
    [
      "quem vê a Matriz sem a empresa",
      [
        ["empresa", 3],
        ["Matriz", 2],
        ["Sede", 4],
        ["Anexo", 2],
      ],
    ],
    [
      "quem vê só o Galpão",
      [
        ["empresa", 3],
        ["Filial", 2],
        ["Galpão", 3],
      ],
    ],
  ];
  const chave = (n: NoDaBrigada) => `${n.unidadeId}/${n.edificacaoId}`;
  const rotulo = (n: NoDaBrigada) => n.nome ?? "empresa";

  for (const [quem, esperada] of ARVORES) {
    it(`${quem}: a árvore é a esperada, cada lugar bate com a lista e o recorte só restringe`, async () => {
      const ator = atores[quem];
      const { nos } = await brigadaPorLugar(ator);
      const ordem = (a: [string, number], z: [string, number]) =>
        a[0].localeCompare(z[0]);
      expect(
        nos.map((n): [string, number] => [rotulo(n), n.pessoas]).sort(ordem),
      ).toEqual([...esperada].sort(ordem));

      const meus = new Map(nos.map((n) => [chave(n), n]));
      const semRecorte = new Set(
        (await listarPessoas(ator, { aba: "brigada" }, TUDO)).itens.map(
          (p) => p.id,
        ),
      );
      // Os SEIS lugares da empresa, não só os que este ator vê.
      const { nos: todos } = await brigadaPorLugar(chefe);
      expect(todos).toHaveLength(6);
      for (const no of todos) {
        const recorte = recorteDe(no);
        const lista = await listarPessoas(ator, recorte, TUDO);
        const meu = meus.get(chave(no));
        // O número do nó; zero no lugar que a árvore dele não mostra.
        expect([rotulo(no), lista.total]).toEqual([
          rotulo(no),
          meu?.pessoas ?? 0,
        ]);
        for (const p of lista.itens) {
          // Só restringe: ninguém que não viria sem o recorte.
          expect(semRecorte.has(p.id)).toBe(true);
          // Quem vem tem, entre os cargos que a lista mostra a este ator, um
          // dado exatamente ali.
          expect(
            p.cargos.some(
              (c) =>
                (c.unidadeId ?? null) === no.unidadeId &&
                (c.edificacaoId ?? null) === no.edificacaoId,
            ),
          ).toBe(true);
        }
        // Com o cargo junto: o número do cargo no nó; zero onde não vê.
        for (const c of no.cargos) {
          const dele = meu?.cargos.find((m) => m.id === c.id)?.pessoas ?? 0;
          expect([
            rotulo(no),
            c.nome,
            (await listarPessoas(ator, { ...recorte, cargoId: c.id }, TUDO))
              .total,
          ]).toEqual([rotulo(no), c.nome, dele]);
        }
      }
    });
  }

  it("quem tem cargo em dois lugares não aparece pelo lugar que quem pede não vê", async () => {
    const nomesDe = async (quem: string, filtros: FiltrosDePessoas) =>
      (await listarPessoas(atores[quem], filtros, TUDO)).itens
        .map((p) => p.nome)
        .sort();
    const noAnexo = { lugar: "predio", edificacaoId: oAnexo };
    const naFilial = { lugar: "unidade", unidadeId: aFilial };
    const noGalpao = { lugar: "predio", edificacaoId: oGalpao };
    // A Duda é da Sede e do Anexo: quem vê só a Sede a vê na Sede, não no Anexo.
    expect(await nomesDe("quem vê só a Sede", noAnexo)).toEqual([]);
    expect(
      await nomesDe("quem vê só a Sede", {
        lugar: "predio",
        edificacaoId: aSede,
      }),
    ).toContain("Duda Sede e Anexo");
    // O Téo é da Sede e da Filial: quem vê a Matriz não o acha pela Filial.
    expect(await nomesDe("quem vê a Matriz sem a empresa", naFilial)).toEqual(
      [],
    );
    expect(await nomesDe("quem vê a Matriz sem a empresa", noAnexo)).toEqual([
      "Ari do Anexo",
      "Duda Sede e Anexo",
    ]);
    // O Quim é da empresa e do Galpão: quem vê só a Sede o acha pela empresa,
    // e não pelo Galpão.
    expect(await nomesDe("quem vê só a Sede", { lugar: "empresa" })).toContain(
      "Quim Empresa e Galpão",
    );
    expect(await nomesDe("quem vê só a Sede", noGalpao)).toEqual([]);
    // Quem vê só o Galpão não acha ninguém pela Matriz, pela Sede nem pelo
    // Anexo, e acha o Téo pela Filial (o nó de cima do Galpão).
    for (const recorte of [
      { lugar: "unidade", unidadeId: aMatriz },
      { lugar: "predio", edificacaoId: aSede },
      noAnexo,
    ]) {
      expect(await nomesDe("quem vê só o Galpão", recorte)).toEqual([]);
    }
    expect(await nomesDe("quem vê só o Galpão", naFilial)).toEqual([
      "Fábio da Filial",
      "Téo Sede e Filial",
    ]);
    // E o cargo que a lista mostra de quem veio é só o do lugar visto: do Téo,
    // quem vê só o Galpão recebe o da Filial, não o da Sede.
    const teo = (
      await listarPessoas(atores["quem vê só o Galpão"], naFilial, TUDO)
    ).itens.find((p) => p.nome === "Téo Sede e Filial");
    expect(teo?.cargos.map((c) => c.edificacaoId ?? c.unidadeId)).toEqual([
      aFilial,
    ]);
  });
});
