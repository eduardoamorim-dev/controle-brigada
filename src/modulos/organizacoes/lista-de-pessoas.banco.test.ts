import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import {
  diasEntre,
  hojeEmBrasilia,
  somarDias,
} from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { arquivarUnidade, criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  situacaoDasPessoas,
  tiposDeTreinamento,
} from "@/modulos/treinamentos/consulta";
import * as treinos from "@/modulos/treinamentos/operacoes";
import { criarCargo } from "./cargos";
import { convidar } from "./convites";
import { listarPessoas } from "./lista-de-pessoas";
import {
  criarAcessoPorCpf,
  listarCargosParaDar,
  listarEquipe,
  type Pessoa,
} from "./pessoas";
import { AcessoNegado, type Ator } from "./pode";
import { atribuicaoCargo, membro } from "./schema";
import { carregarContextoDaEmpresa, criarOrganizacao } from "./servico";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// A lista nova de Pessoas não decide quem vê quem: fatia a lista de hoje. A
// prova é comparar, para cada público, com `listarEquipe` e com
// `situacaoDasPessoas`.

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];
const HOJE = hojeEmBrasilia();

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
  const [matriz] = await estruturaDaEmpresa(ator);
  return { ator, unidadeId: matriz.id };
}

const novoCargo = async (dono: Ator, permissoes: string[]) =>
  (
    await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    )
  ).id;

/** Uma pessoa da empresa; sem `cargoId`, sem cargo nenhum. */
async function pessoa(
  dono: Ator,
  nome: string,
  cargoId: string | null,
  unidadeId: string | null = null,
  edificacaoId: string | null = null,
) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id, nome })
      .returning();
    if (cargoId) {
      await tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId,
        edificacaoId,
      });
    }
  });
  return atorDe(conta.id);
}

/** A lista sem as colunas novas: tem de ser a de hoje. */
const semTreinamento = (
  itens: Awaited<ReturnType<typeof listarPessoas>>["itens"],
) => itens.map(({ treinamento: _fora, ultimoMaster: _tambem, ...p }) => p);

let dono: Ator;
let unidadeId: string;
let sede: string;
let anexo: string;
let brigadista: string;
let jose: Ator;
let bia: Ator;
let chefeDaSede: Ator;
let atribuidor: Ator;
let soInspeciona: Ator;
let outra: Ator;
let venceu: string;

beforeAll(async () => {
  ({ ator: dono, unidadeId } = await novaEmpresa("Pessoas A"));
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        dono,
        { unidadeId, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  sede = await predio("Sede");
  anexo = await predio("Anexo");
  brigadista = await novoCargo(dono, ["rondas.inspecionar"]);
  jose = await pessoa(dono, "José da Sede", brigadista, unidadeId, sede);
  bia = await pessoa(dono, "Bia do Anexo", brigadista, unidadeId, anexo);
  await pessoa(dono, "Caio sem cargo", null);
  chefeDaSede = await pessoa(
    dono,
    "Chefe da Sede",
    await novoCargo(dono, ["brigada.ver"]),
    unidadeId,
    sede,
  );
  atribuidor = await pessoa(
    dono,
    "Quem dá cargo",
    await novoCargo(dono, ["empresa.atribuir"]),
  );
  soInspeciona = await pessoa(
    dono,
    "Só inspeciona",
    brigadista,
    unidadeId,
    sede,
  );
  await convidar(
    dono,
    {
      nome: "Convidada",
      email: emailAleatorio(),
      cargoId: brigadista,
      // A unidade de um prédio nunca vem do pedido: só o prédio.
      edificacaoId: sede,
    },
    ip,
  );
  await aguardarEnvios();

  // O José com certificado vencido; a Bia, em dia.
  const [curso] = await tiposDeTreinamento(dono);
  const turma = async (data: string, de: Ator) => {
    const { id } = await treinos.criarTreinamento(
      dono,
      {
        chave: randomUUID(),
        tipoId: curso.id,
        data,
        cargaHoraria: 4,
        instrutorNome: "Bombeiro de fora",
        participantes: [de.membroId],
      },
      ip,
    );
    await treinos.marcarPresenca(
      dono,
      { id, membroIds: [de.membroId], presenca: "presente" },
      ip,
    );
    await treinos.fecharTreinamento(dono, { id }, ip);
  };
  await turma(somarDias(HOJE, -500), jose);
  await turma(somarDias(HOJE, -10), bia);
  const dele = (await situacaoDasPessoas(dono)).find(
    (p) => p.membroId === jose.membroId,
  );
  venceu = dele?.certificados[0].venceEm ?? "";

  ({ ator: outra } = await novaEmpresa("Pessoas B"));
}, 180_000);

describe("listarPessoas", () => {
  it("entrega a cada público as mesmas pessoas e os mesmos dados de hoje", async () => {
    for (const ator of [dono, chefeDaSede, atribuidor, outra]) {
      const hoje = await listarEquipe(ator);
      const nova = await listarPessoas(ator);
      expect(semTreinamento(nova.itens)).toEqual(hoje);
      expect(nova.total).toBe(hoje.length);
      expect(nova.abas.todas).toBe(hoje.length);
      expect(nova.temMais).toBe(false);
    }
    // Quem vê só a Sede não recebe quem só tem cargo no Anexo.
    const daSede = (await listarPessoas(chefeDaSede)).itens.map((p) => p.nome);
    expect(daSede).toContain("José da Sede");
    expect(daSede).not.toContain("Bia do Anexo");
    expect(daSede).not.toContain("Caio sem cargo");
  });

  it("recusa quem a lista de hoje recusa", async () => {
    await expect(listarPessoas(soInspeciona)).rejects.toBeInstanceOf(
      AcessoNegado,
    );
    await expect(listarEquipe(soInspeciona)).rejects.toBeInstanceOf(
      AcessoNegado,
    );
  });

  it("não mistura empresas", async () => {
    const dela = await listarPessoas(outra);
    expect(dela.itens).toHaveLength(1);
    expect(dela.itens[0].euMesmo).toBe(true);
  });

  it("conta cada aba pelo que ela abre", async () => {
    const { abas } = await listarPessoas(dono);
    // Dono, José, Bia, Caio, Chefe, Quem dá cargo, Só inspeciona e o convite.
    expect(abas).toEqual({ todas: 8, brigada: 6, treinamento: 1, convite: 1 });
    for (const aba of ["todas", "brigada", "treinamento", "convite"] as const) {
      const lista = await listarPessoas(dono, { aba });
      expect(lista.aba).toBe(aba);
      expect(lista.total).toBe(abas[aba]);
      expect(lista.itens).toHaveLength(abas[aba]);
      // As contagens não mudam com a aba escolhida.
      expect(lista.abas).toEqual(abas);
    }
    const aRenovar = await listarPessoas(dono, { aba: "treinamento" });
    expect(aRenovar.itens.map((p) => p.nome)).toEqual(["José da Sede"]);
    const convites = await listarPessoas(dono, { aba: "convite" });
    expect(convites.itens.map((p) => p.tipo)).toEqual(["convite"]);
    // Aba que não existe é "todas".
    expect((await listarPessoas(dono, { aba: "x" })).aba).toBe("todas");
  });

  it("mostra a validade só de quem a pessoa já vê em Treinamentos", async () => {
    const de = async (ator: Ator, nome: string) =>
      (await listarPessoas(ator)).itens.find((p) => p.nome === nome)
        ?.treinamento;
    expect(await de(dono, "José da Sede")).toEqual({
      situacao: "vencido",
      venceEm: venceu,
    });
    expect((await de(dono, "Bia do Anexo"))?.situacao).toBe("em_dia");
    expect(await de(dono, "Caio sem cargo")).toEqual({
      situacao: null,
      venceEm: null,
    });
    expect(await de(dono, "Convidada")).toBeNull();
    expect(await de(chefeDaSede, "José da Sede")).toEqual({
      situacao: "vencido",
      venceEm: venceu,
    });
    // Quem dá cargo vê a lista inteira, mas não vê a brigada: nenhuma validade
    // além da própria, e a aba fica vazia para ele.
    expect(await de(atribuidor, "José da Sede")).toBeNull();
    expect(await de(atribuidor, "Quem dá cargo")).not.toBeNull();
    expect((await listarPessoas(atribuidor)).abas.treinamento).toBe(0);
    // Nunca mais do que a tela de Treinamentos já diz a cada um.
    for (const ator of [dono, chefeDaSede, atribuidor]) {
      const vistos = new Set(
        (await situacaoDasPessoas(ator)).map((p) => p.membroId),
      );
      for (const p of (await listarPessoas(ator)).itens) {
        if (p.treinamento) expect(vistos.has(p.id)).toBe(true);
      }
    }
  });

  it("filtra por nome, lugar e cargo, e as abas acompanham", async () => {
    const nomes = async (filtros: Parameters<typeof listarPessoas>[1]) =>
      (await listarPessoas(dono, filtros)).itens.map((p) => p.nome);
    // Sem acento e sem caixa.
    expect(await nomes({ busca: "JOSE" })).toEqual(["José da Sede"]);
    expect(await nomes({ busca: "j" })).toHaveLength(8);
    // O e-mail não se busca.
    expect(await nomes({ busca: "exemplo.test" })).toEqual([]);
    expect(await nomes({ busca: "@" })).toHaveLength(8);
    expect(await nomes({ edificacaoId: anexo })).toEqual(["Bia do Anexo"]);
    expect((await nomes({ edificacaoId: sede })).sort()).toEqual([
      "Chefe da Sede",
      "Convidada",
      "José da Sede",
      "Só inspeciona",
    ]);
    expect(await nomes({ unidadeId })).toHaveLength(5);
    expect((await nomes({ cargoId: brigadista })).sort()).toEqual([
      "Bia do Anexo",
      "Convidada",
      "José da Sede",
      "Só inspeciona",
    ]);
    // Id torto é ignorado; id de outra empresa não acha ninguém.
    expect(await nomes({ edificacaoId: "torto" })).toHaveLength(8);
    expect(await nomes({ edificacaoId: randomUUID() })).toEqual([]);
    const daSede = await listarPessoas(dono, { edificacaoId: sede });
    expect(daSede.abas).toEqual({
      todas: 4,
      brigada: 3,
      treinamento: 1,
      convite: 1,
    });
  });

  it("fatia por página, na ordem do nome", async () => {
    const tudo = (await listarPessoas(dono)).itens.map((p) => p.nome);
    const pagina = (n: number) =>
      listarPessoas(dono, { pagina: n }, { porPagina: 3 });
    const [p0, p1, p2, p3] = await Promise.all([0, 1, 2, 3].map(pagina));
    expect(p0.itens.map((p) => p.nome)).toEqual(tudo.slice(0, 3));
    expect(p1.itens.map((p) => p.nome)).toEqual(tudo.slice(3, 6));
    expect(p2.itens.map((p) => p.nome)).toEqual(tudo.slice(6, 8));
    expect([p0.temMais, p1.temMais, p2.temMais]).toEqual([true, true, false]);
    expect(p0.total).toBe(8);
    expect(p3.itens).toEqual([]);
    // Página torta vira a primeira.
    expect(
      (await listarPessoas(dono, { pagina: -5 }, { porPagina: 3 })).itens,
    ).toEqual(p0.itens);
  });
});

// O que a tela de hoje calcula com a lista inteira, e a lista por página não
// deixa mais calcular no navegador.
describe("listarPessoas, o que a tela pediu ao servidor", () => {
  /** A conta da tela de hoje (`lista-de-pessoas.tsx`), sobre a lista inteira. */
  async function ultimosPelaTela(ator: Ator) {
    const pessoas = await listarEquipe(ator);
    const masters = (await listarCargosParaDar(ator))
      .filter((c) => c.master)
      .map((c) => c.id);
    const ativo = (p: Pessoa) =>
      p.situacao === "ativo" &&
      p.cargos.some((c) => !c.unidadeId && masters.includes(c.id));
    return pessoas
      .filter(
        (p) =>
          ativo(p) &&
          !pessoas.some(
            (o) =>
              o.id !== p.id &&
              ativo(o) &&
              (p.acesso === "cpf" || o.acesso === "email"),
          ),
      )
      .map((p) => p.id);
  }
  const ultimos = async (ator: Ator) =>
    (await listarPessoas(ator)).itens
      .filter((p) => p.ultimoMaster)
      .map((p) => p.id);

  it("marca o último Master como a tela de hoje, com a equipe inteira e não com a página", async () => {
    expect(await ultimos(dono)).toEqual([dono.membroId]);
    for (const ator of [dono, atribuidor]) {
      expect(await ultimos(ator)).toEqual(await ultimosPelaTela(ator));
    }
    // Na página em que o dono não está, ninguém é marcado; na dele, ele é.
    const paginas = await Promise.all(
      [0, 1, 2].map((pagina) =>
        listarPessoas(dono, { pagina }, { porPagina: 3 }),
      ),
    );
    expect(
      paginas.flatMap((p) => p.itens.filter((i) => i.ultimoMaster)),
    ).toHaveLength(1);
    // Quem não dá cargos não vê quais cargos são Master: sempre falso.
    expect(await ultimos(chefeDaSede)).toEqual([]);
  });

  it("com dois Masters ativos que entram por e-mail, nenhum é o último", async () => {
    const master = (await listarCargosParaDar(dono)).find((c) => c.master);
    if (!master) throw new Error("sem cargo Master");
    await comContexto(dono, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId: dono.organizacaoId,
        membroId: bia.membroId,
        cargoId: master.id,
      }),
    );
    try {
      expect(await ultimos(dono)).toEqual([]);
      expect(await ultimosPelaTela(dono)).toEqual([]);
    } finally {
      await comContexto(dono, (tx) =>
        tx
          .delete(atribuicaoCargo)
          .where(
            and(
              eq(atribuicaoCargo.membroId, bia.membroId),
              eq(atribuicaoCargo.cargoId, master.id),
            ),
          ),
      );
    }
    expect(await ultimos(dono)).toEqual([dono.membroId]);
  });

  it("dá as opções dos filtros só com o que as linhas mostram", async () => {
    const { opcoes } = await listarPessoas(dono);
    expect(opcoes.unidades).toEqual([
      {
        id: unidadeId,
        nome: "Matriz",
        arquivado: false,
        edificacoes: [
          { id: anexo, nome: "Anexo", arquivado: false },
          { id: sede, nome: "Sede", arquivado: false },
        ],
      },
    ]);
    expect(opcoes.cargos.map((c) => c.id)).toContain(brigadista);
    // Não mudam com filtro nem com página.
    expect(
      (await listarPessoas(dono, { aba: "convite", busca: "Conv", pagina: 9 }))
        .opcoes,
    ).toEqual(opcoes);
    // Quem só vê a brigada da Sede: só os cargos e lugares das linhas dela.
    const dela = await listarPessoas(chefeDaSede);
    const nasLinhas = (await listarEquipe(chefeDaSede)).flatMap(
      (p) => p.cargos,
    );
    expect(dela.opcoes.cargos.map((c) => c.id).sort()).toEqual(
      [...new Set(nasLinhas.map((c) => c.id))].sort(),
    );
    expect(dela.opcoes.unidades.flatMap((u) => u.edificacoes)).toEqual([
      { id: sede, nome: "Sede", arquivado: false },
    ]);
    expect(JSON.stringify(dela.opcoes)).not.toContain(anexo);
  });

  it("filtra quem não tem cargo, e não busca por algarismo", async () => {
    const nomes = async (filtros: Parameters<typeof listarPessoas>[1]) =>
      (await listarPessoas(dono, filtros)).itens.map((p) => p.nome);
    expect(await nomes({ cargoId: "sem" })).toEqual(["Caio sem cargo"]);
    // Um CPF digitado junto do nome não entra na busca.
    expect(await nomes({ busca: "José 123.456.789-09" })).toEqual([
      "José da Sede",
    ]);
    expect(await nomes({ busca: "12345678909" })).toHaveLength(8);
  });

  it("filtra pela situação com a regra dos grupos da lista antiga, cada pessoa num só", async () => {
    const tudo = await listarEquipe(dono);
    // A regra da lista antiga, escrita aqui de novo.
    const PENDENTES = [
      "convite-vencido",
      "convite-nao-enviado",
      "senha-vencida",
      "aguardando-senha",
    ];
    const grupo = (p: Pessoa) =>
      p.situacao === "suspenso"
        ? "suspensas"
        : p.cargos.length === 0 || PENDENTES.includes(p.situacao)
          ? "atencao"
          : p.situacao === "ativo"
            ? "ativas"
            : "esperam";
    const ids = async (ator: Ator, situacao: string) =>
      (await listarPessoas(ator, { situacao })).itens.map((p) => p.id).sort();
    let soma = 0;
    for (const s of ["atencao", "esperam", "ativas", "suspensas"]) {
      const esperados = tudo.filter((p) => grupo(p) === s).map((p) => p.id);
      expect(await ids(dono, s)).toEqual(esperados.sort());
      soma += esperados.length;
    }
    expect(soma).toBe(tudo.length);
    // O Caio, sem cargo, pede atenção; a convidada ainda não entrou.
    const nomes = async (situacao: string) =>
      (await listarPessoas(dono, { situacao })).itens.map((p) => p.nome);
    expect(await nomes("atencao")).toEqual(["Caio sem cargo"]);
    expect(await nomes("esperam")).toEqual(["Convidada"]);
    expect(await nomes("suspensas")).toEqual([]);
    // As abas acompanham o filtro; situação torta é ignorada.
    expect((await listarPessoas(dono, { situacao: "esperam" })).abas).toEqual({
      todas: 1,
      brigada: 0,
      treinamento: 0,
      convite: 1,
    });
    expect((await listarPessoas(dono, { situacao: "x" })).total).toBe(8);
    // Quem só vê a brigada da Sede filtra só entre os que já vê.
    const dela = (await listarEquipe(chefeDaSede)).map((p) => p.id).sort();
    const vistos = [
      ...(await ids(chefeDaSede, "atencao")),
      ...(await ids(chefeDaSede, "esperam")),
      ...(await ids(chefeDaSede, "ativas")),
      ...(await ids(chefeDaSede, "suspensas")),
    ].sort();
    expect(vistos).toEqual(dela);
  });

  it("suspensa vai para 'suspensas', e 'aguardando senha' acha quem a lista já marca assim", async () => {
    await comContexto(dono, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso", situacaoAnterior: "ativo" })
        .where(eq(membro.id, jose.membroId)),
    );
    try {
      const suspensas = await listarPessoas(dono, { situacao: "suspensas" });
      expect(suspensas.itens.map((p) => p.nome)).toEqual(["José da Sede"]);
      expect(
        (await listarPessoas(dono, { situacao: "ativas" })).itens.some(
          (p) => p.id === jose.membroId,
        ),
      ).toBe(false);
    } finally {
      await comContexto(dono, (tx) =>
        tx
          .update(membro)
          .set({ situacao: "ativo", situacaoAnterior: null })
          .where(eq(membro.id, jose.membroId)),
      );
    }
    for (const ator of [dono, atribuidor, chefeDaSede]) {
      const marcadas = (await listarEquipe(ator))
        .filter((p) => p.situacao === "aguardando-senha")
        .map((p) => p.id)
        .sort();
      const filtradas = (
        await listarPessoas(ator, { situacao: "aguardando-senha" })
      ).itens
        .map((p) => p.id)
        .sort();
      expect(filtradas).toEqual(marcadas);
    }
  });

  it("homônimos saem sempre na mesma ordem, pelo id, e as páginas não se cruzam", async () => {
    const iguais = [
      await pessoa(dono, "Zé Igual", null),
      await pessoa(dono, "Zé Igual", null),
      await pessoa(dono, "Zé Igual", null),
    ].map((a) => a.membroId);
    const pagina = async (n: number) =>
      (
        await listarPessoas(
          dono,
          { busca: "Zé Igual", pagina: n },
          { porPagina: 1 },
        )
      ).itens.map((p) => p.id);
    const vistos = [
      ...(await pagina(0)),
      ...(await pagina(1)),
      ...(await pagina(2)),
    ];
    expect(vistos).toEqual([...iguais].sort());
    expect(await pagina(0)).toEqual([vistos[0]]);
  });
});

// O que a revisão da T-134s achou sem teste, mais os dois acertos dela. Empresa
// própria, com uma pessoa em cada situação.
describe("listarPessoas, situações, último Master e opções nas bordas", () => {
  let chefe: Ator;
  let matriz: string;
  let aSede: string;
  let oAnexo: string;
  let brig: string;
  let master: string;
  let sara: Ator;
  let cid: string;
  let cida: string;

  /** Só o dono do banco muda estas colunas direto. */
  async function noBanco(sql: string, valores: unknown[]) {
    const banco = new Client({ connectionString: urlDoDono() });
    await banco.connect();
    try {
      await banco.query(sql, valores);
    } finally {
      await banco.end();
    }
  }
  const situacaoDe = (membroId: string, situacao: string) =>
    noBanco(
      `update membro set situacao = $2,
         situacao_anterior = case when $2 = 'suspenso' then 'ativo' end
       where id = $1`,
      [membroId, situacao],
    );
  const darCargo = (membroId: string, cargoId: string, predio?: string) =>
    comContexto(chefe, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId: chefe.organizacaoId,
        membroId,
        cargoId,
        unidadeId: predio ? matriz : null,
        edificacaoId: predio ?? null,
      }),
    );
  const tirarCargo = (membroId: string, cargoId: string) =>
    comContexto(chefe, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(
          and(
            eq(atribuicaoCargo.membroId, membroId),
            eq(atribuicaoCargo.cargoId, cargoId),
          ),
        ),
    );
  const nomes = async (filtros: Parameters<typeof listarPessoas>[1]) =>
    (await listarPessoas(chefe, filtros)).itens.map((p) => p.nome).sort();
  const ultimos = async (ator: Ator) =>
    (await listarPessoas(ator)).itens
      .filter((p) => p.ultimoMaster)
      .map((p) => p.nome)
      .sort();
  /** A conta da tela de hoje, com os cargos que `listarCargosParaDar` dá. */
  async function ultimosPelaTela(ator: Ator) {
    const pessoas = await listarEquipe(ator);
    const masters = (await listarCargosParaDar(ator))
      .filter((c) => c.master)
      .map((c) => c.id);
    const ativo = (p: Pessoa) =>
      p.situacao === "ativo" &&
      p.cargos.some((c) => !c.unidadeId && masters.includes(c.id));
    return pessoas
      .filter(
        (p) =>
          ativo(p) &&
          !pessoas.some(
            (o) =>
              o.id !== p.id &&
              ativo(o) &&
              (p.acesso === "cpf" || o.acesso === "email"),
          ),
      )
      .map((p) => p.nome)
      .sort();
  }

  beforeAll(async () => {
    ({ ator: chefe, unidadeId: matriz } = await novaEmpresa("Pessoas C"));
    const predio = async (nome: string, unidadeId = matriz) =>
      (
        await criarEdificacao(
          chefe,
          { unidadeId, nome, pavimentos: ["Térreo"] },
          ip,
        )
      ).id;
    aSede = await predio("Sede");
    oAnexo = await predio("Anexo");
    brig = await novoCargo(chefe, ["rondas.inspecionar"]);
    master = (await listarCargosParaDar(chefe)).find((c) => c.master)?.id ?? "";

    // Suspensa e sem cargo: é "suspensa", não "precisa de atenção".
    sara = await pessoa(chefe, "Sara Suspensa", null);
    await situacaoDe(sara.membroId, "suspenso");

    // Por CPF, com cargo. Criadas pelo Master: a senha foi entregue.
    const porCpf = async (nome: string) =>
      (
        await criarAcessoPorCpf(
          chefe,
          { nome, cpf: cpfAleatorio(), cargoId: brig, edificacaoId: aSede },
          ip,
        )
      ).membroId;
    await porCpf("Pedro Primeiro Acesso");
    const vencida = await porCpf("Vera Senha Vencida");
    await noBanco(
      `update "user" set senha_provisoria_ate = now() - interval '1 day'
        where id = (select usuario_id from membro where id = $1)`,
      [vencida],
    );
    cid = await porCpf("Cid do CPF");
    cida = await porCpf("Cida do CPF");
    // Cadastrada por quem não vê senha: espera o Master gerar.
    const cadastra = await pessoa(
      chefe,
      "Carla Cadastra",
      // Tem a permissão do cargo que vai dar, senão não pode dá-lo.
      await novoCargo(chefe, ["brigada.cadastrar", "rondas.inspecionar"]),
    );
    await criarAcessoPorCpf(
      cadastra,
      {
        nome: "Ada Aguardando",
        cpf: cpfAleatorio(),
        cargoId: brig,
        edificacaoId: aSede,
      },
      ip,
    );

    // Convites com cargo: um que o provedor recusou, um vencido, um bom.
    const convite = async (nome: string) => {
      await convidar(
        chefe,
        { nome, email: emailAleatorio(), cargoId: brig, edificacaoId: aSede },
        ip,
      );
    };
    await convite("Nei Não Enviado");
    await convite("Vito Vencido");
    await convite("Bento Bom");
    await aguardarEnvios();
    await noBanco(
      "update convite set envio_falhou = true where nome = $1 and organizacao_id = $2",
      ["Nei Não Enviado", chefe.organizacaoId],
    );
    await noBanco(
      "update convite set expira_em = now() - interval '1 day' where nome = $1 and organizacao_id = $2",
      ["Vito Vencido", chefe.organizacaoId],
    );
    await pessoa(chefe, "João 2 Ativo", brig, matriz, aSede);
  }, 240_000);

  it("cada situação cai no grupo da lista antiga", async () => {
    const linhas = Object.fromEntries(
      (await listarEquipe(chefe)).map((p) => [p.nome, p.situacao]),
    );
    expect(linhas).toMatchObject({
      "Sara Suspensa": "suspenso",
      "Pedro Primeiro Acesso": "primeiro-acesso",
      "Vera Senha Vencida": "senha-vencida",
      "Ada Aguardando": "aguardando-senha",
      "Nei Não Enviado": "convite-nao-enviado",
      "Vito Vencido": "convite-vencido",
      "Bento Bom": "convite-enviado",
    });
    // Sem cargo, mas suspensa: fica só em "suspensas".
    expect(await nomes({ situacao: "suspensas" })).toEqual(["Sara Suspensa"]);
    // Todas com cargo: estão em "atenção" pela pendência, e só por ela.
    expect(await nomes({ situacao: "atencao" })).toEqual([
      "Ada Aguardando",
      "Nei Não Enviado",
      "Vera Senha Vencida",
      "Vito Vencido",
    ]);
    expect(await nomes({ situacao: "esperam" })).toEqual([
      "Bento Bom",
      "Cid do CPF",
      "Cida do CPF",
      "Pedro Primeiro Acesso",
    ]);
    expect(await nomes({ situacao: "aguardando-senha" })).toEqual([
      "Ada Aguardando",
    ]);
  });

  it("acha pelo nome inteiro quem tem algarismo no nome, e algarismo sozinho não busca", async () => {
    for (const busca of ["João 2 Ativo", "joao 2", "Joao Ativo", "2 ativo"]) {
      expect(await nomes({ busca })).toEqual(["João 2 Ativo"]);
    }
    const todos = (await listarPessoas(chefe)).total;
    expect((await listarPessoas(chefe, { busca: "2" })).total).toBe(todos);
    expect(
      (await listarPessoas(chefe, { busca: "123.456.789-09" })).total,
    ).toBe(todos);
  });

  it("quem só dá cargo num prédio não recebe a marca de último Master", async () => {
    const noAnexo = await pessoa(
      chefe,
      "Ana Atribui no Anexo",
      await novoCargo(chefe, ["empresa.atribuir"]),
      matriz,
      oAnexo,
    );
    expect(await ultimos(chefe)).toHaveLength(1);
    expect(await ultimos(noAnexo)).toEqual([]);
    expect(await ultimosPelaTela(noAnexo)).toEqual([]);
  });

  it("Master suspenso e convite com o cargo Master não salvam o último", async () => {
    const dono = (await ultimos(chefe))[0];
    await darCargo(sara.membroId, master);
    await convidar(
      chefe,
      {
        nome: "Mia Convidada Master",
        email: emailAleatorio(),
        cargoId: master,
      },
      ip,
    );
    await aguardarEnvios();
    try {
      expect(await ultimos(chefe)).toEqual([dono]);
      expect(await ultimosPelaTela(chefe)).toEqual([dono]);
    } finally {
      await tirarCargo(sara.membroId, master);
    }
  });

  it("Master de CPF não salva o de e-mail; entre os de CPF, basta outro", async () => {
    const dono = (await ultimos(chefe))[0];
    // Um Master ativo por CPF ao lado do dono (e-mail): o dono continua o
    // último (CPF não recupera senha), e o de CPF não é.
    await situacaoDe(cid, "ativo");
    await darCargo(cid, master);
    expect(await ultimos(chefe)).toEqual([dono]);
    expect(await ultimosPelaTela(chefe)).toEqual([dono]);
    // Sem o dono ativo, só o de CPF: ele é o último.
    await situacaoDe(chefe.membroId, "suspenso");
    try {
      expect(await ultimos(chefe)).toEqual(["Cid do CPF"]);
      // Dois de CPF: um salva o outro.
      await situacaoDe(cida, "ativo");
      await darCargo(cida, master);
      expect(await ultimos(chefe)).toEqual([]);
    } finally {
      await situacaoDe(chefe.membroId, "ativo");
      await tirarCargo(cid, master);
      await tirarCargo(cida, master);
    }
    expect(await ultimos(chefe)).toEqual([dono]);
  });

  it("as opções marcam a unidade e o prédio arquivados", async () => {
    const { id: filial } = await criarUnidade(chefe, "Filial", ip);
    const galpao = (
      await criarEdificacao(
        chefe,
        { unidadeId: filial, nome: "Galpão", pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
    await pessoa(chefe, "Gil do Galpão", brig, filial, galpao);
    await pessoa(chefe, "Ula da Filial", brig, filial);
    const daFilial = async () =>
      (await listarPessoas(chefe)).opcoes.unidades.find((u) => u.id === filial);
    expect(await daFilial()).toEqual({
      id: filial,
      nome: "Filial",
      arquivado: false,
      edificacoes: [{ id: galpao, nome: "Galpão", arquivado: false }],
    });
    await arquivarEdificacao(chefe, galpao, true, ip);
    expect((await daFilial())?.edificacoes).toEqual([
      { id: galpao, nome: "Galpão", arquivado: true },
    ]);
    expect((await daFilial())?.arquivado).toBe(false);
    await arquivarUnidade(chefe, filial, true, ip);
    expect((await daFilial())?.arquivado).toBe(true);
  });
});

// As trocas que a revisão da T-131c achou sem teste na coluna e na aba de
// treinamento, e na busca. Empresa própria, com um caso por pessoa.
describe("listarPessoas, treinamento a renovar nas bordas", () => {
  let chefe: Ator;
  let cursoA: string;
  let cursoB: string;
  let cursoVelho: string;
  let ana: Ator;
  let bia: Ator;
  let caio: Ator;
  let davi: Ator;
  let eva: Ator;
  /** Em quantos dias vence um certificado do curso A. */
  let validade: number;
  const venceDe: Record<string, string> = {};

  async function turma(tipoId: string, data: string, de: Ator) {
    const { id } = await treinos.criarTreinamento(
      chefe,
      {
        chave: randomUUID(),
        tipoId,
        data,
        cargaHoraria: 4,
        instrutorNome: "Bombeiro de fora",
        participantes: [de.membroId],
      },
      ip,
    );
    await treinos.marcarPresenca(
      chefe,
      { id, membroIds: [de.membroId], presenca: "presente" },
      ip,
    );
    await treinos.fecharTreinamento(chefe, { id }, ip);
  }
  const linha = async (nome: string) =>
    (await listarPessoas(chefe)).itens.find((p) => p.nome === nome)
      ?.treinamento;
  const aRenovar = async () =>
    (await listarPessoas(chefe, { aba: "treinamento" })).itens
      .map((p) => p.nome)
      .sort();

  beforeAll(async () => {
    ({ ator: chefe } = await novaEmpresa("Pessoas D"));
    const cursos = await tiposDeTreinamento(chefe);
    expect(cursos.length).toBeGreaterThanOrEqual(3);
    [cursoA, cursoB, cursoVelho] = cursos.map((c) => c.id);
    const brig = await novoCargo(chefe, ["rondas.inspecionar"]);
    ana = await pessoa(chefe, "Ana Maria Souza", brig);
    bia = await pessoa(chefe, "Bia Dois Vencidos", brig);
    caio = await pessoa(chefe, "Caio A Vencer", brig);
    davi = await pessoa(chefe, "Davi Suspenso", brig);
    eva = await pessoa(chefe, "Eva Curso Antigo", brig);

    // Ana: um vencido (curso A) e um em dia (curso B). Vale o pior.
    await turma(cursoA, somarDias(HOJE, -500), ana);
    await turma(cursoB, somarDias(HOJE, -10), ana);
    const certificadosDe = async (de: Ator) =>
      (await situacaoDasPessoas(chefe)).find((p) => p.membroId === de.membroId)
        ?.certificados ?? [];
    const daAna = await certificadosDe(ana);
    const vencido = daAna.find((c) => c.situacao === "vencido");
    venceDe.ana = vencido?.venceEm ?? "";
    validade = diasEntre(somarDias(HOJE, -500), venceDe.ana);

    // Bia: dois vencidos, em datas diferentes. Vale a data mais próxima... a
    // que vem primeiro.
    await turma(cursoA, somarDias(HOJE, -500), bia);
    await turma(cursoB, somarDias(HOJE, -700), bia);
    venceDe.bia = (await certificadosDe(bia))
      .flatMap((c) => c.venceEm ?? [])
      .sort()[0];

    // Caio: vence daqui a 15 dias.
    await turma(cursoA, somarDias(HOJE, 15 - validade), caio);
    // Davi: vencido, mas suspenso.
    await turma(cursoA, somarDias(HOJE, -500), davi);
    // Eva: vencido, de um curso que depois foi arquivado.
    await turma(cursoVelho, somarDias(HOJE, -500), eva);
  }, 240_000);

  it("a coluna mostra o pior certificado, com o vencimento dele", async () => {
    expect(validade).toBeGreaterThan(30);
    // Vencido e em dia: vencido, com a data do vencido.
    expect(await linha("Ana Maria Souza")).toEqual({
      situacao: "vencido",
      venceEm: venceDe.ana,
    });
    // Dois vencidos: a data que vem primeiro.
    const daBia = await linha("Bia Dois Vencidos");
    expect(daBia).toEqual({ situacao: "vencido", venceEm: venceDe.bia });
    expect(venceDe.bia < venceDe.ana).toBe(true);
    // A vencer em 15 dias.
    expect(await linha("Caio A Vencer")).toEqual({
      situacao: "breve",
      venceEm: somarDias(HOJE, 15),
    });
  });

  it("a aba conta vencido e a vencer, e não conta suspenso nem curso arquivado", async () => {
    // Todos ativos, curso em uso: os cinco estão na aba.
    expect(await aRenovar()).toEqual([
      "Ana Maria Souza",
      "Bia Dois Vencidos",
      "Caio A Vencer",
      "Davi Suspenso",
      "Eva Curso Antigo",
    ]);
    const banco = new Client({ connectionString: urlDoDono() });
    await banco.connect();
    try {
      await banco.query(
        "update membro set situacao = 'suspenso', situacao_anterior = 'ativo' where id = $1",
        [davi.membroId],
      );
      await banco.query(
        "update tipo_de_treinamento set arquivado_em = now() where id = $1",
        [cursoVelho],
      );
    } finally {
      await banco.end();
    }
    expect(await aRenovar()).toEqual([
      "Ana Maria Souza",
      "Bia Dois Vencidos",
      "Caio A Vencer",
    ]);
    expect((await listarPessoas(chefe)).abas.treinamento).toBe(3);
    // A linha da Eva continua existindo, sem certificado que valha.
    expect(await linha("Eva Curso Antigo")).toEqual({
      situacao: null,
      venceEm: null,
    });
    // A do Davi ainda mostra o vencido: só a aba deixa de cobrar.
    expect((await linha("Davi Suspenso"))?.situacao).toBe("vencido");
  });

  it("a busca acha pelo meio do nome", async () => {
    const nomes = async (busca: string) =>
      (await listarPessoas(chefe, { busca })).itens.map((p) => p.nome);
    expect(await nomes("maria")).toEqual(["Ana Maria Souza"]);
    expect(await nomes("SOUZA")).toEqual(["Ana Maria Souza"]);
    expect(await nomes("ria so")).toEqual(["Ana Maria Souza"]);
  });
});
