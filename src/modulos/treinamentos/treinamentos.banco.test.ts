import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, like, sql } from "drizzle-orm";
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
import { opcoesDaAta } from "@/modulos/atas/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import {
  hojeEmBrasilia,
  somarDias,
  somarMeses,
} from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { listarEquipe } from "@/modulos/organizacoes/pessoas";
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

describe("datas e teto de tipos", () => {
  it("com presença marcada, a data não vai para o futuro", async () => {
    const e = await empresa();
    const pedido = novo(e, [e.ator]);
    const { id } = await op.criarTreinamento(e.ator, pedido, ip);
    await op.marcarPresenca(
      e.ator,
      { id, membroIds: [e.ator.membroId], presenca: "ausente" },
      ip,
    );
    const amanha = { ...pedido, id, data: somarDias(hoje, 1) };
    expect(
      await recusa(() =>
        op.editarTreinamento(e.ator, { ...amanha, versao: 1 }, ip),
      ),
    ).toMatch("Limpe as presenças");
    // Para trás pode; e, sem marca, para a frente também.
    await op.editarTreinamento(
      e.ator,
      { ...pedido, id, data: somarDias(hoje, -1), versao: 1 },
      ip,
    );
    await op.marcarPresenca(
      e.ator,
      { id, membroIds: [e.ator.membroId], presenca: null },
      ip,
    );
    await op.editarTreinamento(e.ator, { ...amanha, versao: 2 }, ip);
  });

  it("a data vai até 5 anos para trás; a que já tinha continua", async () => {
    const e = await empresa();
    const piso = somarMeses(hoje, -60);
    const antiga = novo(e, [], { data: somarDias(piso, -1) });
    expect(await recusa(() => op.criarTreinamento(e.ator, antiga, ip))).toBe(
      "A data vai até 5 anos para trás.",
    );
    const pedido = novo(e, [], { data: piso });
    const { id } = await op.criarTreinamento(e.ator, pedido, ip);
    // O tempo passou e a turma ficou mais velha que o piso.
    const velha = somarMeses(hoje, -72);
    await comContexto(e.ator, (tx) =>
      tx.update(treinamento).set({ data: velha }).where(eq(treinamento.id, id)),
    );
    await op.editarTreinamento(
      e.ator,
      { ...pedido, id, data: velha, cargaHoraria: 8, versao: 1 },
      ip,
    );
  });

  it("o teto de 100 é dos ativos, ao criar e ao reativar", async () => {
    const e = await empresa();
    const tipo = (nome: string) => ({ nome, validadeMeses: 12 });
    const sobram = 100 - TIPOS_INICIAIS.length;
    let ultimo = "";
    for (let i = 0; i < sobram; i++) {
      ultimo = (await op.criarTipo(e.ator, tipo(`Tipo ${i}`), ip)).id;
    }
    const cheio = "São no máximo 100 tipos ativos. Arquive um antes.";
    expect(await recusa(() => op.criarTipo(e.ator, tipo("Demais"), ip))).toBe(
      cheio,
    );
    const arquivado = { ...tipo("Guardado"), id: ultimo };
    await op.editarTipo(
      e.ator,
      { ...arquivado, versao: 1, arquivado: true },
      ip,
    );
    await op.criarTipo(e.ator, tipo("No lugar"), ip);
    expect(
      await recusa(() =>
        op.editarTipo(
          e.ator,
          { ...arquivado, versao: 2, arquivado: false },
          ip,
        ),
      ),
    ).toBe(cheio);
  }, 60_000);
});

describe("tetos e listas", () => {
  it("500 tipos no total: reativar continua", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into ${tipoDeTreinamento}
        (organizacao_id, nome, arquivado_em)
        select ${org}, 'Velho ' || n, now()
          from generate_series(1, ${500 - TIPOS_INICIAIS.length}) n`),
    );
    expect(
      await recusa(() =>
        op.criarTipo(e.ator, { nome: "Mais um", validadeMeses: 12 }, ip),
      ),
    ).toBe(
      "A empresa já tem 500 tipos, contando os arquivados. Reative um arquivado em vez de criar outro.",
    );
    const velho = (await consulta.tiposDeTreinamento(e.ator)).find(
      (x) => x.arquivado,
    );
    if (!velho) throw new Error("sem arquivado");
    await op.editarTipo(
      e.ator,
      {
        id: velho.id,
        versao: velho.versao,
        nome: velho.nome,
        validadeMeses: 12,
        arquivado: false,
      },
      ip,
    );
  });

  it("20.000 turmas na empresa; o reenvio do último passa", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into ${treinamento}
        (organizacao_id, tipo_id, data, carga_horaria, chave, envio, situacao)
        select ${org}, ${e.tipo}, ${hoje}::date, 4, gen_random_uuid(), 'x', 'cancelado'
          from generate_series(1, 19999)`),
    );
    const pedido = novo(e, []);
    const { id } = await op.criarTreinamento(e.ator, pedido, ip);
    expect(
      await recusa(() => op.criarTreinamento(e.ator, novo(e, []), ip)),
    ).toMatch("chegou a 20.000 treinamentos");
    expect(await op.criarTreinamento(e.ator, pedido, ip)).toEqual({ id });
  }, 60_000);

  it("a lista corta pelo alcance antes de contar e paginar", async () => {
    const e = await empresa();
    const eu = await pessoa(e, "Só participa");
    const daSede = await pessoa(e, "Vê a sede", ["brigada.ver"], e.sede);
    const geral = await op.criarTreinamento(e.ator, novo(e, []), ip);
    const sede = await op.criarTreinamento(
      e.ator,
      novo(e, [], { edificacaoId: e.sede }),
      ip,
    );
    const anexo = await op.criarTreinamento(
      e.ator,
      novo(e, [eu], {
        edificacaoId: e.anexo,
        instrutorId: daSede.membroId,
        instrutorNome: null,
      }),
      ip,
    );
    const ids = async (ator: Ator, filtros = {}) => {
      const r = await consulta.listarTreinamentos(ator, filtros);
      expect(r.total).toBe(r.itens.length);
      return r.itens.map((i) => i.id).sort();
    };
    const ordem = (...x: { id: string }[]) => x.map((i) => i.id).sort();
    expect(await ids(e.ator)).toEqual(ordem(geral, sede, anexo));
    expect(await ids(daSede)).toEqual(ordem(sede, anexo));
    expect(await ids(daSede, { meus: true })).toEqual(ordem(anexo));
    expect(await ids(eu)).toEqual(ordem(anexo));
    expect(await ids(e.ator, { meus: true })).toEqual([]);
    // Cargo na unidade inteira: os prédios dela, nem o da empresa nem o de outra.
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const daFilial = await op.criarTreinamento(
      e.ator,
      novo(e, [], { unidadeId: filial }),
      ip,
    );
    const daMatriz = await pessoa(e, "Vê a matriz", ["brigada.ver"], e.sede);
    await comContexto(e.ator, (tx) =>
      tx
        .update(atribuicaoCargo)
        .set({ edificacaoId: null })
        .where(eq(atribuicaoCargo.membroId, daMatriz.membroId)),
    );
    const naMatriz = await consulta.listarTreinamentos(
      await atorDe(daMatriz.usuarioId),
    );
    expect(naMatriz.itens.map((i) => i.id).sort()).toEqual(ordem(sede, anexo));
    expect(await ids(e.ator)).toContain(daFilial.id);
    const alem = await consulta.listarTreinamentos(e.ator, { pagina: 1 });
    expect([alem.total, alem.itens.length]).toEqual([4, 0]);
  });

  it("tipos: arquivado só para quem cuida deles; participante, só os seus", async () => {
    const e = await empresa();
    const eu = await pessoa(e, "Participa");
    const daSede = await pessoa(e, "Vê", ["brigada.ver"], e.sede);
    const todos = await consulta.tiposDeTreinamento(e.ator);
    const [meu, outro] = todos;
    await op.criarTreinamento(e.ator, novo(e, [eu], { tipoId: meu.id }), ip);
    const nomes = async (ator: Ator) =>
      (await consulta.tiposDeTreinamento(ator)).map((x) => x.nome);
    expect(await nomes(eu)).toEqual([meu.nome]);
    expect(await nomes(daSede)).toHaveLength(todos.length);
    for (const t of [meu, outro]) {
      await op.editarTipo(
        e.ator,
        { ...t, validadeMeses: 12, arquivado: true },
        ip,
      );
    }
    // Arquivado, o tipo da própria turma continua: é o filtro dela.
    expect(await nomes(eu)).toEqual([meu.nome]);
    expect(await nomes(daSede)).toHaveLength(todos.length - 2);
    // E quem vê turmas de outros recebe o arquivado das que vê.
    const [, , terceiro] = todos;
    await op.criarTreinamento(
      e.ator,
      novo(e, [], { tipoId: terceiro.id, edificacaoId: e.sede }),
      ip,
    );
    await op.editarTipo(
      e.ator,
      { ...terceiro, validadeMeses: 12, arquivado: true },
      ip,
    );
    expect(await nomes(daSede)).toContain(terceiro.nome);
    expect(await nomes(daSede)).toHaveLength(todos.length - 2);
    // O arquivado de uma turma que ela não vê (outro prédio) não chega.
    const quarto = todos[3];
    await op.criarTreinamento(
      e.ator,
      novo(e, [], { tipoId: quarto.id, edificacaoId: e.anexo }),
      ip,
    );
    await op.editarTipo(
      e.ator,
      { ...quarto, validadeMeses: 12, arquivado: true },
      ip,
    );
    expect(await nomes(daSede)).not.toContain(quarto.nome);
    expect(await nomes(e.ator)).toHaveLength(todos.length);
  });

  it("prédio arquivado depois não trava a edição; lugar novo arquivado, sim", async () => {
    const e = await empresa();
    const pedido = novo(e, [], { edificacaoId: e.sede });
    const { id } = await op.criarTreinamento(e.ator, pedido, ip);
    await arquivarEdificacao(e.ator, e.sede, true, ip);
    await arquivarEdificacao(e.ator, e.anexo, true, ip);
    await op.editarTreinamento(
      e.ator,
      { ...pedido, id, cargaHoraria: 8, versao: 1 },
      ip,
    );
    expect(
      await recusa(() =>
        op.editarTreinamento(
          e.ator,
          { ...pedido, id, edificacaoId: e.anexo, versao: 2 },
          ip,
        ),
      ),
    ).toBe("Este lugar não existe.");
    // A unidade já gravada também continua valendo depois de arquivada.
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const na = novo(e, [], { unidadeId: filial });
    const turma = await op.criarTreinamento(e.ator, na, ip);
    await comContexto(e.ator, (tx) =>
      tx
        .update(unidade)
        .set({ arquivadoEm: new Date() })
        .where(eq(unidade.id, filial)),
    );
    await op.editarTreinamento(
      e.ator,
      { ...na, id: turma.id, cargaHoraria: 8, versao: 1 },
      ip,
    );
  });

  it("50 turmas por pessoa por dia, com envios juntos", async () => {
    const e = await empresa();
    const primeiro = novo(e, []);
    const { id } = await op.criarTreinamento(e.ator, primeiro, ip);
    const r = await Promise.all(
      Array.from({ length: 54 }, () =>
        recusa(() => op.criarTreinamento(e.ator, novo(e, []), ip)),
      ),
    );
    const cheio =
      "Você já criou 50 turmas hoje. O limite é por dia: crie as próximas amanhã.";
    expect(r.filter((x) => x === cheio)).toHaveLength(5);
    expect(r.filter((x) => x !== cheio)).toHaveLength(49);
    expect(await op.criarTreinamento(e.ator, primeiro, ip)).toEqual({ id });
    const outra = await pessoa(e, "Também cuida", ["brigada.treinamentos"]);
    await op.criarTreinamento(outra, novo(e, []), ip);
    // O que foi criado ontem não conta.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    onTestFinished(() => dono.end());
    await dono.query(
      "update auditoria set criado_em = criado_em - interval '1 day' where alvo_id = $1",
      [id],
    );
    await op.criarTreinamento(e.ator, novo(e, []), ip);
  }, 60_000);

  it("prédio aberto em unidade arquivada não é lugar novo", async () => {
    const e = await empresa();
    const pedido = novo(e, [], { edificacaoId: e.sede });
    const { id } = await op.criarTreinamento(e.ator, pedido, ip);
    await comContexto(e.ator, (tx) =>
      tx
        .update(unidade)
        .set({ arquivadoEm: new Date() })
        .where(eq(unidade.id, e.unidadeId)),
    );
    expect(
      await recusa(() =>
        op.criarTreinamento(e.ator, novo(e, [], { edificacaoId: e.anexo }), ip),
      ),
    ).toBe("Este lugar não existe.");
    expect((await consulta.opcoesDoTreinamento(e.ator))?.edificacoes).toEqual(
      [],
    );
    // O reenvio da que já foi criada devolve a mesma turma; mudado, é outro.
    expect(await op.criarTreinamento(e.ator, pedido, ip)).toEqual({ id });
    expect(
      await recusa(() =>
        op.criarTreinamento(e.ator, { ...pedido, cargaHoraria: 9 }, ip),
      ),
    ).toMatch("já foi");
    // A chave não abre lugar arquivado para um pedido diferente.
    expect(
      await recusa(() =>
        op.criarTreinamento(e.ator, { ...pedido, edificacaoId: e.anexo }, ip),
      ),
    ).toBe("Este lugar não existe.");
    await op.editarTreinamento(
      e.ator,
      { ...pedido, id, cargaHoraria: 8, versao: 1 },
      ip,
    );
  });

  it("cada situação tem a sua frase", async () => {
    const e = await empresa();
    const { id } = await op.criarTreinamento(e.ator, novo(e, [e.ator]), ip);
    await op.fecharTreinamento(e.ator, { id }, ip);
    expect(await recusa(() => op.fecharTreinamento(e.ator, { id }, ip))).toBe(
      "Este treinamento já foi fechado.",
    );
    await op.cancelarTreinamento(e.ator, { id }, ip);
    for (const fn of [
      () => op.fecharTreinamento(e.ator, { id }, ip),
      () => op.confirmarPresenca(e.ator, { id }, ip),
      () => op.mudarParticipantes(e.ator, { id, entram: [], saem: [] }, ip),
      () =>
        op.marcarPresenca(
          e.ator,
          { id, membroIds: [e.ator.membroId], presenca: "presente" },
          ip,
        ),
    ]) {
      expect(await recusa(fn)).toBe("Este treinamento foi cancelado.");
    }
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

describe("o filtro por lugar não conta onde a pessoa tem cargo", () => {
  it("de quem é visto por um lugar, o cargo em outro não entra no filtro", async () => {
    const e = await empresa();
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    // Ana: Sede e Anexo. Bia: Sede e a unidade Filial.
    const ana = await pessoa(e, "Ana", [], e.sede);
    const bia = await pessoa(e, "Bia", [], e.sede);
    await comContexto(e.ator, async (tx) => {
      for (const [quem, unidadeId, edificacaoId] of [
        [ana, e.unidadeId, e.anexo],
        [bia, filial, null],
      ] as const) {
        const [ja] = await tx
          .select()
          .from(atribuicaoCargo)
          .where(eq(atribuicaoCargo.membroId, quem.membroId));
        await tx.insert(atribuicaoCargo).values({
          organizacaoId: e.ator.organizacaoId,
          membroId: quem.membroId,
          cargoId: ja.cargoId,
          unidadeId,
          edificacaoId,
        });
      }
    });
    const chefe = await pessoa(e, "Chefe", CHEFE, e.sede);
    const { id } = await op.criarTreinamento(
      e.ator,
      novo(e, [ana, bia], { data: somarMeses(hoje, -13) }),
      ip,
    );
    await op.marcarPresenca(
      e.ator,
      {
        id,
        membroIds: [ana.membroId, bia.membroId],
        presenca: "presente",
      },
      ip,
    );
    await op.fecharTreinamento(e.ator, { id }, ip);
    const nomes = async (quem: Ator, lugar = {}) =>
      (await consulta.oQueVence(quem, lugar)).map((v) => v.nome);
    const anexo = { edificacaoId: e.anexo };
    const naFilial = { unidadeId: filial };

    for (const lugar of [{}, { edificacaoId: e.sede }]) {
      expect(await nomes(chefe, lugar)).toEqual(["Ana", "Bia"]);
    }
    expect(await nomes(chefe, anexo)).toEqual([]);
    expect(await nomes(chefe, naFilial)).toEqual([]);
    // Quem vê os cargos da empresa toda filtra por qualquer um.
    expect(await nomes(e.ator, anexo)).toEqual(["Ana"]);
    expect(await nomes(e.ator, naFilial)).toEqual(["Bia"]);
    // A própria pessoa filtra por todos os cargos dela.
    const atual = async (quem: Ator) => {
      const contexto = await carregarContextoDaEmpresa(quem.usuarioId);
      if (!contexto) throw new Error("sem contexto");
      return contexto.ator;
    };
    expect(await nomes(await atual(ana), anexo)).toEqual(["Ana"]);
    expect(await nomes(await atual(bia), naFilial)).toEqual(["Bia"]);
  });
});

describe("o que a tela nova lê junto", () => {
  it("podeConfirmar acompanha o que a confirmação aceita", async () => {
    const e = await empresa();
    const ana = await pessoa(e, "Ana", [], e.sede);
    const criar = async (data: string, quem: Ator[]) =>
      (await op.criarTreinamento(e.ator, novo(e, quem, { data }), ip)).id;
    const aberta = await criar(hoje, [ana]);
    const futura = await criar(somarDias(hoje, 7), [ana]);
    const deOutros = await criar(hoje, [e.ator]);
    const fechada = await criar(somarDias(hoje, -1), [ana]);
    await op.fecharTreinamento(e.ator, { id: fechada }, ip);
    const comFalta = await criar(hoje, [ana]);
    await op.marcarPresenca(
      e.ator,
      { id: comFalta, membroIds: [ana.membroId], presenca: "ausente" },
      ip,
    );
    const linhas = async (quem: Ator) =>
      new Map(
        (await consulta.listarTreinamentos(quem)).itens.map((t) => [
          t.id,
          t.podeConfirmar,
        ]),
      );
    const deAna = await linhas(ana);
    expect(deAna.get(aberta)).toBe(true);
    // Onde diz que não, a confirmação também recusa.
    for (const id of [futura, fechada, comFalta]) {
      expect(deAna.get(id)).toBe(false);
      await expect(op.confirmarPresenca(ana, { id }, ip)).rejects.toThrow();
    }
    // Quem cuida vê a turma dos outros, mas não confirma por ninguém.
    expect((await linhas(e.ator)).get(aberta)).toBe(false);
    expect((await linhas(e.ator)).get(deOutros)).toBe(true);
    await op.confirmarPresenca(ana, { id: aberta }, ip);
    expect((await linhas(ana)).get(aberta)).toBe(false);
  });

  it("vejoOutros e os lugares, por alcance", async () => {
    const e = await empresa();
    const chefe = await pessoa(e, "Chefe", CHEFE, e.sede);
    const leitor = await pessoa(e, "Leitor", ["brigada.ver"], e.sede);
    const ana = await pessoa(e, "Ana", [], e.sede);
    for (const [quem, esperado] of [
      [e.ator, true],
      [chefe, true],
      [leitor, true],
      [ana, false],
    ] as const) {
      expect((await consulta.listarTreinamentos(quem)).vejoOutros).toBe(
        esperado,
      );
    }
    expect(await consulta.lugaresDoTreinamento(leitor)).toBeNull();
    expect(await consulta.lugaresDoTreinamento(ana)).toBeNull();
    const doChefe = await consulta.lugaresDoTreinamento(chefe);
    expect(doChefe?.unidades).toEqual([]);
    expect(doChefe?.edificacoes.map((p) => p.nome)).toEqual(["Sede"]);
    // São os mesmos lugares do formulário.
    for (const quem of [e.ator, chefe]) {
      const opcoes = await consulta.opcoesDoTreinamento(quem);
      expect(await consulta.lugaresDoTreinamento(quem)).toEqual({
        unidades: opcoes?.unidades,
        edificacoes: opcoes?.edificacoes,
      });
    }
  });
});

describe("o cargo na lista de quem pode ser marcado", () => {
  it("só os cargos que quem pede vê, na turma e na ata", async () => {
    const e = await empresa();
    const cargoNovo = async (nome: string, permissoes: string[]) =>
      (await criarCargo(e.ator, { nome, descricao: "", permissoes }, ip)).id;
    const da = async (quem: Ator, cargoId: string, predio?: string) =>
      comContexto(e.ator, (tx) =>
        tx.insert(atribuicaoCargo).values({
          organizacaoId: e.ator.organizacaoId,
          membroId: quem.membroId,
          cargoId,
          unidadeId: predio ? e.unidadeId : null,
          edificacaoId: predio ?? null,
        }),
      );
    const socorrista = await cargoNovo("Socorrista", ["rondas.ver"]);
    const lider = await cargoNovo("Líder de andar", ["rondas.ver"]);
    const geral = await cargoNovo("Apoio geral", ["rondas.ver"]);
    const atribui = await cargoNovo("Escala", ["empresa.atribuir"]);
    const ana = await pessoa(e, "Ana", [], e.sede);
    await da(ana, socorrista, e.sede);
    await da(ana, lider, e.anexo);
    const caio = await pessoa(e, "Caio", [], e.anexo);
    await da(caio, geral);
    const chefe = await pessoa(e, "Chefe", [...CHEFE, "brigada.atas"], e.sede);
    // Como o chefe, e ainda dá cargo no Anexo: em Pessoas vê os cargos de lá.
    const nova = await pessoa(e, "Escala", [...CHEFE, "brigada.atas"], e.sede);
    await da(nova, atribui, e.anexo);
    // As permissões são lidas quando o ator é montado: monta de novo.
    const escala = await atorDe(nova.usuarioId);
    const semVer = await pessoa(
      e,
      "Sem ver",
      ["brigada.treinamentos", "brigada.atas"],
      e.sede,
    );

    const cargosDe = (lista: { nome: string; cargo: string | null }[]) =>
      new Map(lista.map((p) => [p.nome, p.cargo]));
    const gerado = expect.stringMatching(/^Cargo [0-9a-f]{8}$/);

    for (const opcoes of [
      (q: Ator) => consulta.opcoesDoTreinamento(q),
      (q: Ator) => opcoesDaAta(q),
    ]) {
      const doMaster = cargosDe((await opcoes(e.ator))?.pessoas ?? []);
      const daAna = doMaster.get("Ana")?.split(", ") ?? [];
      // O cargo do `pessoa()` e os dois dados à mão, em ordem alfabética.
      expect(daAna).toEqual([gerado, "Líder de andar", "Socorrista"]);

      const doChefe = cargosDe((await opcoes(chefe))?.pessoas ?? []);
      expect(doChefe.get("Ana")?.split(", ")).toEqual([gerado, "Socorrista"]);
      // Caio aparece pelo cargo da empresa inteira; o do Anexo não sai.
      expect(doChefe.get("Caio")).toBe("Apoio geral");
      expect([...doChefe.values()].join()).not.toContain("Líder de andar");
      // Quem pode dar cargo no Anexo vê o de lá, como em Pessoas.
      const daEscala = cargosDe((await opcoes(escala))?.pessoas ?? []);
      expect(daEscala.get("Ana")?.split(", ")).toEqual(daAna);
      // Os próprios, todos, mesmo o que vale só onde ela não vê.
      expect(daEscala.get("Escala")?.split(", ")).toEqual([gerado, "Escala"]);

      // Ninguém recebe aqui um cargo que a lista de Pessoas não mostre.
      for (const quem of [e.ator, chefe, escala]) {
        const emPessoas = new Map(
          (await listarEquipe(quem)).map((p) => [
            p.id,
            [...new Set(p.cargos.map((c) => c.nome))]
              .sort((a, b) => a.localeCompare(b, "pt-BR"))
              .join(", ") || null,
          ]),
        );
        for (const p of (await opcoes(quem))?.pessoas ?? []) {
          expect(p.cargo).toBe(emPessoas.get(p.id));
        }
      }

      // Sem brigada.ver: só a própria pessoa, com o cargo dela.
      const deQuemNaoVe = (await opcoes(semVer))?.pessoas ?? [];
      expect(deQuemNaoVe).toEqual([
        { id: semVer.membroId, nome: "Sem ver", cargo: gerado },
      ]);
    }
  }, 60_000);
});
