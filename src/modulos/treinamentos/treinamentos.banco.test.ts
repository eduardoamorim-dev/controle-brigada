import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { Client } from "pg";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { auditoria } from "@/modulos/auditoria/schema";
import {
  hojeEmBrasilia,
  somarDias,
  somarMeses,
} from "@/modulos/equipamentos/regras";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { criarUnidade } from "@/modulos/estrutura/unidades";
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
import * as consulta from "./consulta";
import * as op from "./operacoes";
import { TIPOS_INICIAIS } from "./regras";
import { participacao, tipoDeTreinamento, treinamento } from "./schema";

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
    nomeDaEmpresa: "Treinos",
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
  const tipos = await consulta.tiposDeTreinamento(ator);
  return { ator, unidadeId: matriz.id, sede, anexo, tipo: tipos[0].id };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com um cargo próprio, num prédio ou na empresa inteira. */
async function pessoa(
  e: Empresa,
  nome: string,
  permissoes: string[] = [],
  predio?: string,
): Promise<Ator> {
  const { id: cargoId } = await criarCargo(
    e.ator,
    {
      nome: `Cargo ${randomUUID().slice(0, 8)}`,
      descricao: "",
      // Cargo sem permissão nenhuma não existe: uma que não mexe aqui.
      permissoes: permissoes.length > 0 ? permissoes : ["rondas.ver"],
    },
    ip,
  );
  const usuarioId = await conta();
  const { organizacaoId } = e.ator;
  await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId, nome })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: predio ? e.unidadeId : null,
      edificacaoId: predio ?? null,
    });
  });
  return atorDe(usuarioId);
}

const novo = (
  e: Empresa,
  participantes: Ator[],
  mais: Partial<op.DadosDoTreinamento> = {},
) => ({
  chave: randomUUID(),
  tipoId: e.tipo,
  data: hoje,
  cargaHoraria: 4,
  instrutorNome: "Bombeiro de fora",
  participantes: participantes.map((p) => p.membroId),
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

const SEM_PERMISSAO = "Você não tem permissão para fazer isso.";
const SUMIU = "Treinamento não encontrado.";
const CHEFE = ["brigada.ver", "brigada.treinamentos"];

const nomes = (
  ficha: Awaited<ReturnType<typeof consulta.fichaDoTreinamento>>,
) => ficha?.participantes.map((p) => p.nome);

let a: Empresa;
let b: Empresa;
let naSede: Ator;
let noAnexo: Ator;
let chefeDaSede: Ator;

beforeAll(async () => {
  a = await empresa();
  b = await empresa();
  naSede = await pessoa(a, "Ana da Sede", [], a.sede);
  noAnexo = await pessoa(a, "Bia do Anexo", [], a.anexo);
  chefeDaSede = await pessoa(a, "Chefe da Sede", CHEFE, a.sede);
}, 60_000);

describe("tipos", () => {
  it("toda empresa nasce com os do protótipo, com 12 meses", async () => {
    const tipos = await consulta.tiposDeTreinamento(b.ator);
    expect(tipos.map((t) => t.nome).sort()).toEqual([...TIPOS_INICIAIS].sort());
    expect(new Set(tipos.map((t) => t.validadeMeses))).toEqual(new Set([12]));
  });

  it("só quem cuida da empresa inteira mexe, e o nome não repete", async () => {
    const dados = { nome: "Resgate em altura", validadeMeses: null };
    expect(await recusa(() => op.criarTipo(chefeDaSede, dados, ip))).toBe(
      SEM_PERMISSAO,
    );
    const { id } = await op.criarTipo(a.ator, dados, ip);
    expect(
      await recusa(() =>
        op.criarTipo(a.ator, { ...dados, nome: "resgate EM altura" }, ip),
      ),
    ).toBe("Já existe um tipo com este nome.");
    expect(
      await recusa(() =>
        op.criarTipo(a.ator, { nome: "Zero", validadeMeses: 0 }, ip),
      ),
    ).toMatch("de 1 a 120");
    // O de outra empresa não existe aqui.
    expect(
      await recusa(() =>
        op.editarTipo(b.ator, { ...dados, id, versao: 1 }, ip),
      ),
    ).toBe("Este tipo não existe.");
    await op.editarTipo(
      a.ator,
      { ...dados, id, versao: 1, arquivado: true },
      ip,
    );
    expect(
      await recusa(() =>
        op.editarTipo(a.ator, { ...dados, id, versao: 1 }, ip),
      ),
    ).toMatch("Alguém mudou");
    expect(
      await recusa(() =>
        op.criarTreinamento(a.ator, novo(a, [], { tipoId: id }), ip),
      ),
    ).toBe("Escolha o tipo.");
  });
});

describe("alcance", () => {
  it("quem cuida de um prédio cria nele, com quem já vê", async () => {
    const criar = (mais: object, quem: Ator[] = [naSede]) =>
      recusa(() => op.criarTreinamento(chefeDaSede, novo(a, quem, mais), ip));
    expect(await criar({ edificacaoId: a.sede })).toBe("ok");
    expect(await criar({ edificacaoId: a.anexo })).toBe(SEM_PERMISSAO);
    expect(await criar({ unidadeId: a.unidadeId })).toBe(SEM_PERMISSAO);
    expect(await criar({})).toBe(SEM_PERMISSAO);
    expect(await criar({ edificacaoId: b.sede })).toBe(
      "Este lugar não existe.",
    );
    expect(await criar({ edificacaoId: a.sede }, [noAnexo])).toMatch(
      "não pode entrar na lista",
    );
    expect(
      await criar({ edificacaoId: a.sede, instrutorId: noAnexo.membroId }),
    ).toBe("Escolha o instrutor.");
  });

  it("cada um vê o do seu lugar; quem participa vê só a si", async () => {
    const doAnexo = await op.criarTreinamento(
      a.ator,
      novo(a, [noAnexo, naSede], { edificacaoId: a.anexo }),
      ip,
    );
    const daEmpresa = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede, noAnexo]),
      ip,
    );
    for (const { id } of [doAnexo, daEmpresa]) {
      expect(await consulta.fichaDoTreinamento(chefeDaSede, id)).toBeNull();
      expect(
        await recusa(() => op.cancelarTreinamento(chefeDaSede, { id }, ip)),
      ).toBe(SUMIU);
      const minha = await consulta.fichaDoTreinamento(naSede, id);
      expect(nomes(minha)).toEqual(["Ana da Sede"]);
      expect(minha?.outros).toBe(0);
    }
    const meus = await consulta.listarTreinamentos(naSede);
    expect(meus.itens.map((t) => t.participantes)).toEqual(
      meus.itens.map(() => null),
    );
    expect(meus.itens.map((t) => t.id)).toContain(daEmpresa.id);
    expect(
      (await consulta.listarTreinamentos(chefeDaSede)).itens.map((t) => t.id),
    ).not.toContain(doAnexo.id);

    // Quem vê o prédio, sem cuidar, vê os de lá e só as pessoas que já vê.
    const leitor = await pessoa(a, "Leitor do Anexo", ["brigada.ver"], a.anexo);
    const visto = await consulta.fichaDoTreinamento(leitor, doAnexo.id);
    expect(nomes(visto)).toEqual(["Bia do Anexo"]);
    expect(visto?.outros).toBe(1);
    expect(visto?.pode).toMatchObject({ editar: false, marcar: false });
    expect(
      await recusa(() => op.fecharTreinamento(leitor, { id: doAnexo.id }, ip)),
    ).toBe(SEM_PERMISSAO);
  });

  it("outra empresa não vê nem mexe", async () => {
    const { id } = await op.criarTreinamento(a.ator, novo(a, [naSede]), ip);
    expect(await consulta.fichaDoTreinamento(b.ator, id)).toBeNull();
    for (const mexer of [
      () => op.fecharTreinamento(b.ator, { id }, ip),
      () => op.confirmarPresenca(b.ator, { id }, ip),
      () =>
        op.marcarPresenca(
          b.ator,
          { id, membroIds: [naSede.membroId], presenca: "presente" },
          ip,
        ),
    ]) {
      expect(await recusa(mexer)).toBe(SUMIU);
    }
    expect((await consulta.listarTreinamentos(b.ator)).total).toBe(0);
    expect(
      await recusa(() => op.criarTreinamento(b.ator, novo(b, [naSede]), ip)),
    ).toMatch("não pode entrar na lista");
    // Nem gravando direto na tabela.
    await expect(
      comContexto(b.ator, (tx) =>
        tx.insert(participacao).values({
          organizacaoId: b.ator.organizacaoId,
          treinamentoId: id,
          membroId: b.ator.membroId,
        }),
      ),
    ).rejects.toThrow();
    for (const tabela of [treinamento, participacao]) {
      expect(
        await comContexto(b.ator, (tx) => tx.$count(tabela)),
        "isolamento",
      ).toBe(0);
    }
    await expect(
      comContexto(a.ator, (tx) => tx.delete(treinamento)),
    ).rejects.toThrow();
    await expect(
      comContexto(a.ator, (tx) => tx.delete(tipoDeTreinamento)),
    ).rejects.toThrow();
  });
});

describe("mudanças", () => {
  const acoes = async (id: string) =>
    (
      await comContexto(a.ator, (tx) =>
        tx.select().from(auditoria).where(eq(auditoria.alvoId, id)),
      )
    )
      .map((r) => r.acao)
      .sort();

  it("editar: só aberto, na versão atual e em lugar que se cuida", async () => {
    const { id } = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede], { edificacaoId: a.sede }),
      ip,
    );
    const editar = (quem: Ator, mais: object = {}, versao = 1) =>
      recusa(() =>
        op.editarTreinamento(
          quem,
          { ...novo(a, [], { edificacaoId: a.sede }), id, versao, ...mais },
          ip,
        ),
      );
    expect(await editar(chefeDaSede, { edificacaoId: a.anexo })).toBe(
      SEM_PERMISSAO,
    );
    expect(await editar(naSede)).toBe(SEM_PERMISSAO);
    // O tipo ganha outra validade; quem já existe fica com a que tinha.
    const [tipo] = (await consulta.tiposDeTreinamento(a.ator)).filter(
      (t) => t.id === a.tipo,
    );
    await op.editarTipo(a.ator, { ...tipo, validadeMeses: 24 }, ip);
    expect(await editar(chefeDaSede, { cargaHoraria: 8 })).toBe("ok");
    const ficha = await consulta.fichaDoTreinamento(a.ator, id);
    expect([ficha?.cargaHoraria, ficha?.validadeMeses]).toEqual([8, 12]);
    expect(await editar(a.ator, {}, 1)).toMatch("Alguém mudou");
    await op.fecharTreinamento(a.ator, { id }, ip);
    expect(await editar(a.ator, {}, 3)).toMatch("já foi fechado");
    expect(await acoes(id)).toEqual([
      "treinamento.criado",
      "treinamento.editado",
      "treinamento.fechado",
    ]);
    await op.editarTipo(
      a.ator,
      { ...tipo, versao: tipo.versao + 1, validadeMeses: 12 },
      ip,
    );
  });

  it("arquivar o tipo só com verdadeiro ou falso", async () => {
    const [tipo] = await consulta.tiposDeTreinamento(b.ator);
    expect(
      await recusa(() =>
        op.editarTipo(
          b.ator,
          { ...tipo, arquivado: "texto qualquer" as never },
          ip,
        ),
      ),
    ).toMatch("Recarregue");
  });

  it("a lista: entra quem se vê, sai quem está, e fica na auditoria", async () => {
    const { id } = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede], { edificacaoId: a.sede }),
      ip,
    );
    const mudar = (quem: Ator, entram: Ator[], saem: Ator[] = []) =>
      recusa(() =>
        op.mudarParticipantes(
          quem,
          {
            id,
            entram: entram.map((p) => p.membroId),
            saem: saem.map((p) => p.membroId),
          },
          ip,
        ),
      );
    expect(await mudar(chefeDaSede, [noAnexo])).toMatch("não pode entrar");
    expect(await mudar(chefeDaSede, [chefeDaSede], [naSede])).toBe("ok");
    expect(nomes(await consulta.fichaDoTreinamento(a.ator, id))).toEqual([
      "Chefe da Sede",
    ]);
    expect(
      await recusa(() =>
        op.marcarPresenca(
          a.ator,
          { id, membroIds: [naSede.membroId], presenca: "presente" },
          ip,
        ),
      ),
    ).toMatch("não está na lista");
    expect(
      await recusa(() =>
        op.mudarParticipantes(
          a.ator,
          {
            id,
            entram: Array.from({ length: 500 }, () => randomUUID()),
            saem: [],
          },
          ip,
        ),
      ),
    ).toMatch("não pode entrar");
    expect(await acoes(id)).toEqual([
      "treinamento.criado",
      "treinamento.participantes",
    ]);
    await op.cancelarTreinamento(a.ator, { id }, ip);
    expect(await acoes(id)).toContain("treinamento.cancelado");
  });

  it("suspenso não entra na lista nem conduz", async () => {
    const fora = await pessoa(a, "Suspensa", [], a.sede);
    await comContexto(a.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso", situacaoAnterior: "ativo" })
        .where(eq(membro.id, fora.membroId)),
    );
    expect(
      await recusa(() => op.criarTreinamento(a.ator, novo(a, [fora]), ip)),
    ).toMatch("não pode entrar");
    expect(
      await recusa(() =>
        op.criarTreinamento(
          a.ator,
          novo(a, [], { instrutorId: fora.membroId }),
          ip,
        ),
      ),
    ).toBe("Escolha o instrutor.");
  });

  it("marcar antes da data é recusado a quem cuida", async () => {
    const { id } = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede], { data: somarDias(hoje, 1) }),
      ip,
    );
    expect(
      await recusa(() =>
        op.marcarPresenca(
          a.ator,
          { id, membroIds: [naSede.membroId], presenca: "presente" },
          ip,
        ),
      ),
    ).toBe("O treinamento ainda não aconteceu.");
  });
});

describe("quem perdeu o acesso enquanto o pedido esperava", () => {
  it("não grava com o que tinha antes", async () => {
    const chefe = await pessoa(a, "Chefe de passagem", CHEFE);
    const { id } = await op.criarTreinamento(a.ator, novo(a, [naSede]), ip);
    const gravacoes = [
      () => op.criarTipo(chefe, { nome: "Novo tipo", validadeMeses: 12 }, ip),
      () => op.criarTreinamento(chefe, novo(a, []), ip),
      () => op.fecharTreinamento(chefe, { id }, ip),
    ];
    // O pedido leva o ator de antes; no banco, o cargo já saiu.
    await comContexto(a.ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, chefe.membroId)),
    );
    for (const gravar of gravacoes) {
      expect(await recusa(gravar)).toMatch(/permissão|não encontrado/);
    }
    await comContexto(a.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso", situacaoAnterior: "ativo" })
        .where(eq(membro.id, chefe.membroId)),
    );
    for (const gravar of gravacoes) {
      expect(await recusa(gravar)).toBe(SEM_PERMISSAO);
    }
    expect((await consulta.fichaDoTreinamento(a.ator, id))?.situacao).toBe(
      "aberto",
    );
  });
});

describe("repetir o envio", () => {
  it("não cria dois, e a mesma chave não vale para outra coisa", async () => {
    const e = await empresa();
    const pedido = novo(e, [e.ator]);
    const primeiro = await op.criarTreinamento(e.ator, pedido, ip);
    const repetidos = await Promise.all([
      op.criarTreinamento(e.ator, pedido, ip),
      op.criarTreinamento(e.ator, pedido, ip),
    ]);
    expect(repetidos.map((r) => r.id)).toEqual([primeiro.id, primeiro.id]);
    expect((await consulta.listarTreinamentos(e.ator)).total).toBe(1);
    expect(
      await recusa(() =>
        op.criarTreinamento(e.ator, { ...pedido, cargaHoraria: 8 }, ip),
      ),
    ).toMatch("O primeiro envio já foi gravado");
    // A chave é da empresa: a de outra não atrapalha nem revela nada.
    const outra = await empresa();
    const la = await op.criarTreinamento(
      outra.ator,
      { ...novo(outra, []), chave: pedido.chave },
      ip,
    );
    expect(la.id).not.toBe(primeiro.id);
  });
});

describe("presença", () => {
  it("a própria pessoa só confirma a própria, com o treinamento aberto", async () => {
    const { id } = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede, noAnexo]),
      ip,
    );
    await op.confirmarPresenca(naSede, { id }, ip);
    const ficha = await consulta.fichaDoTreinamento(a.ator, id);
    expect(ficha?.participantes.map((p) => [p.presenca, p.marcadaPor])).toEqual(
      [
        ["presente", "propria"],
        [null, null],
      ],
    );
    // Marcar os outros, ou a si por outra porta, é de quem cuida.
    for (const alvo of [noAnexo, naSede]) {
      expect(
        await recusa(() =>
          op.marcarPresenca(
            naSede,
            { id, membroIds: [alvo.membroId], presenca: "presente" },
            ip,
          ),
        ),
      ).toBe(SEM_PERMISSAO);
    }
    expect(
      await recusa(() => op.confirmarPresenca(chefeDaSede, { id }, ip)),
    ).toBe(SUMIU);
    await op.marcarPresenca(
      a.ator,
      { id, membroIds: [noAnexo.membroId], presenca: "ausente" },
      ip,
    );
    expect(
      await recusa(() => op.confirmarPresenca(noAnexo, { id }, ip)),
    ).toMatch("Sua falta");
    expect(
      (await consulta.fichaDoTreinamento(a.ator, id))?.participantes[1]
        .marcadaPor,
    ).toBe("conducao");
    await op.fecharTreinamento(a.ator, { id }, ip);
    expect(
      await recusa(() => op.confirmarPresenca(naSede, { id }, ip)),
    ).toMatch("já foi fechado");
    // Depois de fechado, quem cuida corrige, e fica na auditoria.
    await op.marcarPresenca(
      a.ator,
      { id, membroIds: [noAnexo.membroId], presenca: "presente" },
      ip,
    );
    const registros = await comContexto(a.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(like(auditoria.acao, "treinamento.presenca%")),
    );
    expect(
      registros
        .filter((r) => r.alvoId === id)
        .map((r) => r.acao)
        .sort(),
    ).toEqual([
      "treinamento.presenca",
      "treinamento.presenca_confirmada",
      "treinamento.presenca_corrigida",
    ]);
    expect(JSON.stringify(registros)).not.toMatch(/Ana da Sede|@exemplo/);
  });

  it("o instrutor marca enquanto aberto, e não fecha nem muda a lista", async () => {
    const instrutor = await pessoa(a, "Instrutora");
    const { id } = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede, noAnexo], {
        instrutorId: instrutor.membroId,
        instrutorNome: null,
      }),
      ip,
    );
    const ficha = await consulta.fichaDoTreinamento(instrutor, id);
    expect(nomes(ficha)).toEqual(["Ana da Sede", "Bia do Anexo"]);
    expect(ficha?.instrutor).toBe("Instrutora");
    const marcar = () =>
      op.marcarPresenca(
        instrutor,
        { id, membroIds: [naSede.membroId], presenca: "presente" },
        ip,
      );
    expect(await recusa(marcar)).toBe("ok");
    expect(
      await recusa(() => op.fecharTreinamento(instrutor, { id }, ip)),
    ).toBe(SEM_PERMISSAO);
    expect(
      await recusa(() =>
        op.mudarParticipantes(
          instrutor,
          { id, entram: [], saem: [naSede.membroId] },
          ip,
        ),
      ),
    ).toBe(SEM_PERMISSAO);
    await op.fecharTreinamento(a.ator, { id }, ip);
    expect(await recusa(marcar)).toBe(SEM_PERMISSAO);
    // Fechado, quem só conduziu deixa de ver a lista; quem cuida continua.
    const depois = await consulta.fichaDoTreinamento(instrutor, id);
    expect(depois?.participantes).toEqual([]);
    expect(depois?.tipo).toBeTruthy();
    expect(nomes(await consulta.fichaDoTreinamento(a.ator, id))).toHaveLength(
      2,
    );
    await op.cancelarTreinamento(a.ator, { id }, ip);
    expect(
      (await consulta.fichaDoTreinamento(instrutor, id))?.participantes,
    ).toEqual([]);
  });

  it("quem cuida e não está na lista não confirma nada", async () => {
    const { id } = await op.criarTreinamento(a.ator, novo(a, [naSede]), ip);
    expect(await recusa(() => op.confirmarPresenca(a.ator, { id }, ip))).toBe(
      "Esta pessoa não está na lista do treinamento.",
    );
  });

  it("antes da data não se marca nem se fecha", async () => {
    const { id } = await op.criarTreinamento(
      a.ator,
      novo(a, [naSede], { data: somarDias(hoje, 1) }),
      ip,
    );
    for (const mexer of [
      () => op.confirmarPresenca(naSede, { id }, ip),
      () => op.fecharTreinamento(a.ator, { id }, ip),
    ]) {
      expect(await recusa(mexer)).toBe("O treinamento ainda não aconteceu.");
    }
  });
});

describe("vencimento e o que vence", () => {
  let e: Empresa;
  let ana: Ator;
  let bia: Ator;
  let chefe: Ator;

  async function feito(data: string, quem: Ator[], tipoId = e.tipo) {
    const { id } = await op.criarTreinamento(
      e.ator,
      novo(e, quem, { data, tipoId }),
      ip,
    );
    await op.marcarPresenca(
      e.ator,
      { id, membroIds: quem.map((p) => p.membroId), presenca: "presente" },
      ip,
    );
    await op.fecharTreinamento(e.ator, { id }, ip);
    return id;
  }

  const vence = async (quem: Ator, lugar = {}) =>
    (await consulta.oQueVence(quem, lugar)).map(
      (v) => `${v.nome}:${v.situacao}`,
    );

  beforeAll(async () => {
    e = await empresa();
    ana = await pessoa(e, "Ana", [], e.sede);
    bia = await pessoa(e, "Bia", [], e.anexo);
    chefe = await pessoa(e, "Chefe", CHEFE, e.sede);
  }, 60_000);

  it("só presença em treinamento fechado vale, e vale o mais recente", async () => {
    const haUmAno = somarMeses(hoje, -12);
    const { id } = await op.criarTreinamento(
      e.ator,
      novo(e, [ana], { data: somarDias(haUmAno, -5) }),
      ip,
    );
    await op.confirmarPresenca(ana, { id }, ip);
    expect(await vence(e.ator)).toEqual([]);
    await op.fecharTreinamento(e.ator, { id }, ip);
    await feito(somarDias(haUmAno, 10), [bia]);
    expect(await vence(e.ator)).toEqual(["Ana:vencido", "Bia:breve"]);
    // Refeito hoje, sai da lista; cancelado o novo, volta.
    const refeito = await feito(hoje, [ana]);
    expect(await vence(e.ator)).toEqual(["Bia:breve"]);
    await op.cancelarTreinamento(e.ator, { id: refeito }, ip);
    expect(await vence(e.ator)).toEqual(["Ana:vencido", "Bia:breve"]);
  });

  it("falta e presença sem marca não dão validade", async () => {
    const faltou = await pessoa(e, "Faltou", [], e.sede);
    const semMarca = await pessoa(e, "Sem marca", [], e.sede);
    const { id } = await op.criarTreinamento(
      e.ator,
      novo(e, [faltou, semMarca], { data: somarMeses(hoje, -13) }),
      ip,
    );
    await op.marcarPresenca(
      e.ator,
      { id, membroIds: [faltou.membroId], presenca: "ausente" },
      ip,
    );
    await op.fecharTreinamento(e.ator, { id }, ip);
    for (const quem of [faltou, semMarca]) {
      expect(await vence(quem)).toEqual([]);
      const [eu] = await consulta.situacaoDasPessoas(quem);
      expect(eu.certificados).toEqual([]);
    }
  });

  it("cada um vê o seu; quem cuida, o do seu lugar", async () => {
    expect(await vence(ana)).toEqual(["Ana:vencido"]);
    expect(await vence(chefe)).toEqual(["Ana:vencido"]);
    expect(await vence(e.ator, { edificacaoId: e.anexo })).toEqual([
      "Bia:breve",
    ]);
    // Ver a brigada não basta para acompanhar a validade dos outros.
    const leitor = await pessoa(e, "Leitor", ["brigada.ver"]);
    expect(await vence(leitor)).toEqual([]);
    expect(await vence(b.ator)).toEqual([]);
    const situacao = await consulta.situacaoDasPessoas(chefe);
    expect(situacao.map((p) => p.nome)).not.toContain("Bia");
    expect(
      situacao.find((p) => p.nome === "Ana")?.certificados[0],
    ).toMatchObject({ situacao: "vencido" });
    expect((await consulta.situacaoDasPessoas(ana)).map((p) => p.nome)).toEqual(
      ["Ana"],
    );
  });

  it("filtrar por prédio não traz gente de outra unidade", async () => {
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const longe = await pessoa(e, "Longe");
    await comContexto(e.ator, (tx) =>
      tx
        .update(atribuicaoCargo)
        .set({ unidadeId: filial })
        .where(eq(atribuicaoCargo.membroId, longe.membroId)),
    );
    await feito(somarMeses(hoje, -13), [longe]);
    const tem = async (lugar: object) =>
      (await vence(e.ator, lugar)).includes("Longe:vencido");
    expect(await tem({ edificacaoId: e.sede })).toBe(false);
    expect(await tem({ unidadeId: e.unidadeId })).toBe(false);
    expect(await tem({ unidadeId: filial })).toBe(true);
    expect(await tem({})).toBe(true);
    // Unidade que não é a do prédio, ou prédio que não existe: nada.
    expect(
      await vence(e.ator, { unidadeId: filial, edificacaoId: e.sede }),
    ).toEqual([]);
    expect(await vence(e.ator, { edificacaoId: randomUUID() })).toEqual([]);
    // Sai da lista dos testes seguintes.
    await comContexto(e.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso", situacaoAnterior: "ativo" })
        .where(eq(membro.id, longe.membroId)),
    );
  });

  it("cuidar sem ver a brigada não mostra o nome de ninguém", async () => {
    const soCuida = await pessoa(e, "Só cuida", ["brigada.treinamentos"]);
    expect(await vence(soCuida)).toEqual([]);
    expect(
      (await consulta.situacaoDasPessoas(soCuida)).map((p) => p.nome),
    ).toEqual(["Só cuida"]);
  });

  it("o treinamento que não se abre não vai no certificado", async () => {
    const noOutro = await op.criarTreinamento(
      e.ator,
      novo(e, [ana], { edificacaoId: e.anexo, data: somarDias(hoje, -1) }),
      ip,
    );
    await op.marcarPresenca(
      e.ator,
      { id: noOutro.id, membroIds: [ana.membroId], presenca: "presente" },
      ip,
    );
    await op.fecharTreinamento(e.ator, { id: noOutro.id }, ip);
    const da = async (quem: Ator) =>
      (await consulta.situacaoDasPessoas(quem)).find((p) => p.nome === "Ana")
        ?.certificados[0].treinamentoId;
    expect(await da(chefe)).toBeNull();
    expect(await da(ana)).toBe(noOutro.id);
    // Tirada da lista depois de fechado, o certificado vai junto.
    await op.mudarParticipantes(
      e.ator,
      { id: noOutro.id, entram: [], saem: [ana.membroId] },
      ip,
    );
    expect(await da(ana)).not.toBe(noOutro.id);
  });

  it("tipo arquivado não entra no que vence", async () => {
    const [, outro] = await consulta.tiposDeTreinamento(e.ator);
    await feito(somarMeses(hoje, -13), [ana], outro.id);
    expect(await vence(ana)).toEqual(["Ana:vencido", "Ana:vencido"]);
    await op.editarTipo(e.ator, { ...outro, arquivado: true }, ip);
    expect(await vence(ana)).toEqual(["Ana:vencido"]);
  });

  it("editar o tipo não muda certificado dado; suspenso não alerta", async () => {
    const [tipo] = await consulta.tiposDeTreinamento(e.ator);
    await op.editarTipo(
      e.ator,
      {
        id: tipo.id,
        versao: tipo.versao,
        nome: tipo.nome,
        validadeMeses: null,
      },
      ip,
    );
    expect(await vence(e.ator)).toEqual(["Ana:vencido", "Bia:breve"]);
    await comContexto(e.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso", situacaoAnterior: "ativo" })
        .where(eq(membro.id, bia.membroId)),
    );
    expect(await vence(e.ator)).toEqual(["Ana:vencido"]);
  });

  it("apagada a conta do instrutor, o treinamento fica", async () => {
    const instrutor = await pessoa(e, "De passagem");
    const { id } = await op.criarTreinamento(
      e.ator,
      novo(e, [ana, instrutor], {
        instrutorId: instrutor.membroId,
        instrutorNome: null,
      }),
      ip,
    );
    // Só a conta, como o produto apaga um acesso: a empresa fica.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    onTestFinished(() => dono.end());
    await dono.query("delete from atribuicao_cargo where membro_id = $1", [
      instrutor.membroId,
    ]);
    await dono.query('delete from "user" where id = $1', [instrutor.usuarioId]);
    const ficha = await consulta.fichaDoTreinamento(e.ator, id);
    expect(ficha?.instrutor).toBeNull();
    expect(nomes(ficha)).toEqual(["Ana"]);
  });
});
