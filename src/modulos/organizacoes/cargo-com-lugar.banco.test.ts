import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { listarEquipamentos } from "@/modulos/equipamentos/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { user } from "@/modulos/identidade/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import { criarCargo, editarCargo, excluirCargo } from "./cargos";
import {
  aceitarConvite,
  convidar,
  lerConvite,
  mudarCargoDoConvite,
  reenviarConvite,
} from "./convites";
import { lugaresOndeAtribuo } from "./lugares";
import {
  criarAcessoPorCpf,
  definirCargos,
  listarCargosParaDar,
  listarEquipe,
} from "./pessoas";
import { atribuicaoCargo, edificacao, membro, unidade } from "./schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "./servico";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const ip = ipAleatorio();

afterAll(async () => {
  await aguardarEnvios();
  const criadas: string[] = [];
  for (const id of usuarios) {
    const contexto = await carregarContextoDaEmpresa(id);
    if (!contexto) continue;
    const linhas = await comContexto(contexto.ator, (tx) =>
      tx.select({ id: membro.usuarioId }).from(membro),
    );
    criadas.push(...linhas.map((l) => l.id));
  }
  await apagarUsuarios([...new Set([...usuarios, ...criadas])]);
});

/** Matriz com dois prédios (Sede e Anexo) e Filial com um (Galpão). */
async function empresa() {
  const usuarioId = randomUUID();
  usuarios.push(usuarioId);
  await db.insert(user).values({
    id: usuarioId,
    name: "Dona",
    email: emailAleatorio(),
    emailVerified: true,
  });
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Empresa de teste",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  const { ator } = contexto;
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const { id: filial } = await criarUnidade(ator, "Filial", ip);
  const predio = async (unidadeId: string, nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  const sede = await predio(matriz.id, "Sede");
  const anexo = await predio(matriz.id, "Anexo");
  const galpao = await predio(filial, "Galpão");
  const cargos = await listarCargos(ator);
  const cargo = (nome: string) => {
    const achado = cargos.find((c) => c.nome === nome);
    if (!achado) throw new Error(`sem o cargo ${nome}`);
    return achado.id;
  };
  return { ator, cargo, matriz: matriz.id, filial, sede, anexo, galpao };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;
type Lugar = { unidadeId?: string; edificacaoId?: string };

/** Alguém já ativo, com um cargo num lugar (sem lugar, a empresa inteira). */
async function pessoa(e: Empresa, cargo = "Brigadista", lugar: Lugar = {}) {
  const { membroId } = await criarAcessoPorCpf(
    e.ator,
    { nome: "Pessoa", cpf: cpfAleatorio(), cargoId: e.cargo(cargo), ...lugar },
    ip,
  );
  await comContexto(e.ator, (tx) =>
    tx.update(membro).set({ situacao: "ativo" }).where(eq(membro.id, membroId)),
  );
  return membroId;
}

async function atorDe(e: Empresa, membroId: string) {
  const [linha] = await comContexto(e.ator, (tx) =>
    tx.select().from(membro).where(eq(membro.id, membroId)),
  );
  const contexto = await carregarContextoDaEmpresa(linha.usuarioId);
  if (!contexto) throw new Error("não está ativo");
  return contexto.ator;
}

/** Quem só dá cargos num lugar, com um cargo próprio que tem o de Brigadista. */
async function quemDaEm(e: Empresa, lugar: Lugar) {
  const nome = `Dá cargos ${randomUUID().slice(0, 8)}`;
  const brigadista = (await listarCargos(e.ator)).find(
    (c) => c.nome === "Brigadista",
  );
  const { id } = await criarCargo(
    e.ator,
    {
      nome,
      descricao: "",
      permissoes: [...(brigadista?.permissoes ?? []), "empresa.atribuir"],
    },
    ip,
  );
  const membroId = await pessoa(e);
  await definirCargos(
    e.ator,
    membroId,
    {
      entram: [{ cargoId: id, ...lugar }],
      saem: [{ cargoId: e.cargo("Brigadista") }],
    },
    ip,
  );
  return { membroId, cargoId: id, ator: await atorDe(e, membroId) };
}

/** Os cargos gravados, como "Cargo@Lugar". */
async function cargosDe(e: Empresa, membroId: string) {
  const equipe = await listarEquipe(e.ator);
  return (equipe.find((p) => p.id === membroId)?.cargos ?? [])
    .map((c) => `${c.nome}@${c.lugar.nome ?? "empresa"}`)
    .sort();
}

const recusa = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "ok";
  } catch (erro) {
    return (erro as Error).message;
  }
};

const SEM_PERMISSAO = "Você não tem permissão para fazer isso.";

describe("cargo com lugar", () => {
  it("o brigadista de um prédio nasce vendo só aquele prédio", async () => {
    const e = await empresa();
    for (const [predio, codigo] of [
      [e.sede, "S-1"],
      [e.anexo, "A-1"],
    ]) {
      const [terreo] = await comContexto(e.ator, (tx) =>
        tx.select().from(local).where(eq(local.edificacaoId, predio)),
      );
      await adicionarEquipamentos(
        e.ator,
        {
          chave: randomUUID(),
          tipo: "extintor",
          quantidade: 1,
          codigo,
          localId: terreo.id,
          atributos: { agente: "po_abc", carga: "6" },
        },
        ip,
      );
    }
    const id = await pessoa(e, "Brigadista", { edificacaoId: e.sede });
    const brigadista = await atorDe(e, id);
    const { itens } = await listarEquipamentos(brigadista, "extintor");
    expect(itens.map((i) => i.codigo)).toEqual(["S-1"]);
    expect(await cargosDe(e, id)).toEqual(["Brigadista@Sede"]);
    const [linha] = await comContexto(e.ator, (tx) =>
      tx.select().from(membro).where(eq(membro.id, id)),
    );
    expect(
      (await carregarContextoDaEmpresa(linha.usuarioId))?.cargosComLugar,
    ).toEqual([{ nome: "Brigadista", lugar: "Sede", unidade: "Matriz" }]);
    // Só com "ver a brigada" ali: a própria linha, com o lugar.
    expect(
      (await listarEquipe(brigadista))
        .find((p) => p.euMesmo)
        ?.cargos.map((c) => [c.nome, c.lugar.nome, c.podeTirar]),
    ).toEqual([["Brigadista", "Sede", false]]);
  });

  it("dá, repete, recusa o que já vale de cima e recolhe os de dentro", async () => {
    const e = await empresa();
    const cargoId = e.cargo("Auditor");
    const id = await pessoa(e);
    const dar = (lugar: Lugar) =>
      recusa(() =>
        definirCargos(
          e.ator,
          id,
          { entram: [{ cargoId, ...lugar }], saem: [] },
          ip,
        ),
      );
    expect(await dar({ edificacaoId: e.sede })).toBe("ok");
    expect(await dar({ edificacaoId: e.sede.toUpperCase() })).toBe("ok");
    expect(await dar({ edificacaoId: e.anexo })).toBe("ok");
    expect(await dar({ unidadeId: e.matriz })).toBe("ok");
    const soAuditor = async () =>
      (await cargosDe(e, id)).filter((c) => c.startsWith("Auditor"));
    expect(await soAuditor()).toEqual(["Auditor@Matriz"]);
    expect(await dar({ edificacaoId: e.sede })).toBe(
      "A pessoa já tem este cargo na unidade toda.",
    );
    expect(await dar({})).toBe("ok");
    expect(await soAuditor()).toEqual(["Auditor@empresa"]);
    expect(await dar({ unidadeId: e.filial })).toBe(
      "A pessoa já tem este cargo na empresa inteira.",
    );
    // Cada entrada e cada saída, com o lugar.
    const { itens: registros } = await listarAuditoria(e.ator, {});
    const doAuditor = registros
      .filter((r) => r.campos.cargo === "Auditor")
      .map((r) => `${r.acao} ${r.campos.onde ?? "empresa"}`)
      .sort();
    expect(doAuditor).toEqual([
      "cargo.atribuido Anexo",
      "cargo.atribuido Matriz",
      "cargo.atribuido Sede",
      "cargo.atribuido empresa",
      "cargo.retirado Anexo",
      "cargo.retirado Matriz",
      "cargo.retirado Sede",
    ]);
  });

  it("move o único cargo num pedido só, e nunca fica sem nenhum", async () => {
    const e = await empresa();
    const cargoId = e.cargo("Brigadista");
    const id = await pessoa(e, "Brigadista", { edificacaoId: e.sede });
    const sair = { cargoId, edificacaoId: e.sede };
    expect(
      await recusa(() =>
        definirCargos(e.ator, id, { entram: [], saem: [sair] }, ip),
      ),
    ).toBe("Toda pessoa precisa de pelo menos um cargo. Escolha um.");
    // Salvar sem mudar nada não tira nada.
    await definirCargos(e.ator, id, { entram: [], saem: [] }, ip);
    expect(await cargosDe(e, id)).toEqual(["Brigadista@Sede"]);
    await definirCargos(
      e.ator,
      id,
      { entram: [{ cargoId, edificacaoId: e.anexo }], saem: [sair] },
      ip,
    );
    expect(await cargosDe(e, id)).toEqual(["Brigadista@Anexo"]);
  });

  it("quem dá numa unidade não dá nem tira fora dela, e nada se grava", async () => {
    const e = await empresa();
    const eu = await quemDaEm(e, { unidadeId: e.matriz });
    const cargoId = e.cargo("Brigadista");
    const id = await pessoa(e, "Brigadista", { edificacaoId: e.sede });
    await definirCargos(
      e.ator,
      id,
      { entram: [{ cargoId, edificacaoId: e.galpao }], saem: [] },
      ip,
    );
    const antes = await cargosDe(e, id);
    const bom = { cargoId, edificacaoId: e.anexo };
    for (const fora of [
      { cargoId, edificacaoId: e.galpao },
      { cargoId, unidadeId: e.filial },
      { cargoId },
    ]) {
      // Um item fora derruba o pedido inteiro, na entrada e na saída.
      for (const mudanca of [
        { entram: [bom, fora], saem: [] },
        { entram: [bom], saem: [fora] },
      ]) {
        expect(
          await recusa(() => definirCargos(eu.ator, id, mudanca, ip)),
        ).toBe(SEM_PERMISSAO);
      }
    }
    // A unidade do prédio se lê no banco: o par não vem do pedido.
    expect(
      await recusa(() =>
        definirCargos(
          eu.ator,
          id,
          {
            entram: [{ cargoId, unidadeId: e.matriz, edificacaoId: e.galpao }],
            saem: [],
          },
          ip,
        ),
      ),
    ).toBe("Este lugar não existe mais.");
    // Cargo com permissão que ele não tem, nem no lugar dele.
    expect(
      await recusa(() =>
        definirCargos(
          eu.ator,
          id,
          {
            entram: [{ cargoId: e.cargo("Auditor"), edificacaoId: e.sede }],
            saem: [],
          },
          ip,
        ),
      ),
    ).toBe("Este cargo tem permissões que você não tem.");
    expect(await cargosDe(e, id)).toEqual(antes);
    // Tirar no próprio alcance não mexe fora dele.
    await definirCargos(
      eu.ator,
      id,
      { entram: [], saem: [{ cargoId, edificacaoId: e.sede }] },
      ip,
    );
    expect(await cargosDe(e, id)).toEqual(["Brigadista@Galpão"]);
  });

  it("o Master não se dá num lugar, nem ao adicionar", async () => {
    const e = await empresa();
    const id = await pessoa(e);
    const frase = "O Master vale só na empresa inteira.";
    expect(
      await recusa(() =>
        definirCargos(
          e.ator,
          id,
          {
            entram: [{ cargoId: e.cargo("Master"), unidadeId: e.matriz }],
            saem: [],
          },
          ip,
        ),
      ),
    ).toBe(frase);
    expect(
      await recusa(() => pessoa(e, "Master", { edificacaoId: e.sede })),
    ).toBe(frase);
  });

  it("de um prédio vê quem tem cargo que vale ali, e só esses cargos", async () => {
    const e = await empresa();
    const eu = await quemDaEm(e, { edificacaoId: e.sede });
    const daEmpresa = await pessoa(e);
    const daUnidade = await pessoa(e, "Brigadista", { unidadeId: e.matriz });
    const doAnexo = await pessoa(e, "Brigadista", { edificacaoId: e.anexo });
    await definirCargos(
      e.ator,
      daEmpresa,
      {
        entram: [{ cargoId: e.cargo("Auditor"), edificacaoId: e.galpao }],
        saem: [],
      },
      ip,
    );
    const lista = await listarEquipe(eu.ator);
    const de = (id: string) =>
      lista
        .find((p) => p.id === id)
        ?.cargos.map((c) => [c.nome, c.lugar.nome, c.podeTirar]);
    // PROVISÓRIO: o da unidade toda vale no prédio, e antes ficava escondido.
    expect(de(daUnidade)).toEqual([["Brigadista", "Matriz", false]]);
    expect(de(daEmpresa)).toEqual([["Brigadista", null, false]]);
    expect(de(doAnexo)).toBeUndefined();
    expect(de(e.ator.membroId)).toEqual([["Master", null, false]]);
    expect(lista.every((p) => p.email === null && p.cpf === null)).toBe(true);
    // Quem não aparece na lista também não se alcança pelo id.
    expect(
      await recusa(() =>
        definirCargos(
          eu.ator,
          doAnexo,
          {
            entram: [{ cargoId: e.cargo("Brigadista"), edificacaoId: e.sede }],
            saem: [],
          },
          ip,
        ),
      ),
    ).toBe("Pessoa não encontrada.");
  });

  it("os cargos e os lugares que se oferecem a quem só dá num prédio", async () => {
    const e = await empresa();
    const eu = await quemDaEm(e, { edificacaoId: e.sede });
    const cargos = await listarCargosParaDar(eu.ator);
    expect(cargos.map((c) => c.nome)).toEqual([
      "Brigadista",
      expect.stringMatching(/^Dá cargos/),
    ]);
    expect(cargos[0].posso).toBe(false);
    expect(cargos[0].ondePosso).toEqual({
      empresa: false,
      unidades: [],
      edificacoes: [e.sede],
    });
    expect((await lugaresOndeAtribuo(eu.ator)).unidades).toEqual([
      {
        id: e.matriz,
        nome: "Matriz",
        posso: false,
        edificacoes: [{ id: e.sede, nome: "Sede" }],
      },
    ]);
    const chefe = (await listarCargosParaDar(e.ator)).find(
      (c) => c.nome === "Chefe de brigada",
    );
    expect(chefe?.soNaEmpresa).toEqual(
      expect.arrayContaining(["brigada.cadastrar", "relatorios.exportar"]),
    );
    expect(chefe?.naoEmEdificacao).toEqual(["rondas.planejar"]);
    expect(chefe?.ondePosso.unidades).toContain(e.filial);
  });

  it("dois pedidos ao mesmo tempo gravam um cargo só", async () => {
    const e = await empresa();
    const id = await pessoa(e);
    const entram = [{ cargoId: e.cargo("Auditor"), unidadeId: e.matriz }];
    await Promise.all(
      [1, 2].map(() => definirCargos(e.ator, id, { entram, saem: [] }, ip)),
    );
    expect(await cargosDe(e, id)).toEqual([
      "Auditor@Matriz",
      "Brigadista@empresa",
    ]);
  });

  it("outra empresa: cargo, pessoa e lugar não existem", async () => {
    const a = await empresa();
    const b = await empresa();
    const id = await pessoa(b);
    const dar = (membroId: string, item: { cargoId: string } & Lugar) =>
      recusa(() =>
        definirCargos(b.ator, membroId, { entram: [item], saem: [] }, ip),
      );
    const cargoId = b.cargo("Auditor");
    expect(await dar(a.ator.membroId, { cargoId })).toBe(
      "Pessoa não encontrada.",
    );
    expect(await dar(id, { cargoId: a.cargo("Auditor") })).toMatch(
      "não existe",
    );
    for (const lugar of [{ unidadeId: a.matriz }, { edificacaoId: a.sede }]) {
      expect(await dar(id, { cargoId, ...lugar })).toBe(
        "Este lugar não existe mais.",
      );
      expect(await recusa(() => pessoa(b, "Brigadista", lugar))).toBe(
        "Este lugar não existe mais.",
      );
    }
    expect(await cargosDe(b, id)).toEqual(["Brigadista@empresa"]);
  });

  it("o banco recusa par trocado, prédio sem unidade e cargo repetido", async () => {
    const e = await empresa();
    const id = await pessoa(e);
    const inserir = (unidadeId: string | null, edificacaoId: string | null) =>
      comContexto(e.ator, (tx) =>
        tx.insert(atribuicaoCargo).values({
          organizacaoId: e.ator.organizacaoId,
          membroId: id,
          cargoId: e.cargo("Brigadista"),
          unidadeId,
          edificacaoId,
        }),
      );
    await expect(inserir(e.matriz, e.galpao)).rejects.toThrow();
    await expect(inserir(null, e.sede)).rejects.toThrow();
    // A empresa inteira são dois nulos, e mesmo assim não repete.
    await expect(inserir(null, null)).rejects.toThrow();
  });

  it("prédio arquivado não recebe cargo, mas dá para tirar", async () => {
    const e = await empresa();
    const cargoId = e.cargo("Auditor");
    const id = await pessoa(e);
    const item = { cargoId, edificacaoId: e.sede };
    await definirCargos(e.ator, id, { entram: [item], saem: [] }, ip);
    await arquivarEdificacao(e.ator, e.sede, true, ip);
    const outro = await pessoa(e);
    expect(
      await recusa(() =>
        definirCargos(e.ator, outro, { entram: [item], saem: [] }, ip),
      ),
    ).toBe("Este lugar foi arquivado. Escolha outro.");
    const c = (await listarEquipe(e.ator))
      .find((p) => p.id === id)
      ?.cargos.find((x) => x.nome === "Auditor");
    expect([c?.lugar.arquivado, c?.podeTirar]).toEqual([true, true]);
    await definirCargos(e.ator, id, { entram: [], saem: [item] }, ip);
    expect(await cargosDe(e, id)).toEqual(["Brigadista@empresa"]);
  });

  it("o convite leva o lugar, e morre se ele for arquivado", async () => {
    const e = await empresa();
    const convite = async (edificacaoId: string) => {
      const email = emailAleatorio();
      caixaDeSaida.length = 0;
      await convidar(
        e.ator,
        {
          nome: "Convidada",
          email,
          cargoId: e.cargo("Brigadista"),
          edificacaoId,
        },
        ip,
      );
      await aguardarEnvios();
      const token = caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1];
      return { email, token: token ?? "" };
    };
    const morre = await convite(e.anexo);
    const vive = await convite(e.sede);
    await arquivarEdificacao(e.ator, e.anexo, true, ip);
    expect(await lerConvite(morre.token)).toBeNull();
    expect(
      (await listarEquipe(e.ator))
        .filter((p) => p.tipo === "convite")
        .map((p) => [p.cargos[0].lugar.nome, p.situacao])
        .sort(),
    ).toEqual([
      ["Anexo", "convite-vencido"],
      ["Sede", "convite-enviado"],
    ]);
    // Reenviar e mudar o cargo conferem o lugar gravado.
    const [pendente] = (await listarEquipe(e.ator)).filter(
      (p) => p.tipo === "convite" && p.email === vive.email,
    );
    caixaDeSaida.length = 0;
    await reenviarConvite(e.ator, pendente.id, ip);
    await aguardarEnvios();
    vive.token =
      caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1] ?? "";
    await mudarCargoDoConvite(e.ator, pendente.id, e.cargo("Auditor"), ip, {
      edificacaoId: e.sede,
    });
    const aceite = await aceitarConvite({
      token: vive.token,
      nome: "Convidada",
      hashDaSenha: "x".repeat(20),
      ip,
    });
    expect(aceite?.resultado).toBe("aceito");
    const equipe = await listarEquipe(e.ator);
    const nova = equipe.find((p) => p.email === vive.email);
    expect(nova?.cargos.map((c) => [c.nome, c.lugar.nome])).toEqual([
      ["Auditor", "Sede"],
    ]);
    // O banco também não aceita par trocado no convite.
    await expect(
      comContexto(e.ator, (tx) =>
        tx.execute(sql`update convite set unidade_id = ${e.filial}::uuid,
          edificacao_id = ${e.anexo}::uuid`),
      ),
    ).rejects.toThrow();
  });

  it("criar e editar cargos só num prédio não abre nada", async () => {
    const e = await empresa();
    const { id: cargoId } = await criarCargo(
      e.ator,
      { nome: "Só cargos", descricao: "", permissoes: ["empresa.cargos"] },
      ip,
    );
    const id = await pessoa(e);
    await definirCargos(
      e.ator,
      id,
      {
        entram: [{ cargoId, edificacaoId: e.sede }],
        saem: [{ cargoId: e.cargo("Brigadista") }],
      },
      ip,
    );
    const eu = await atorDe(e, id);
    const dados = { nome: "Novo", descricao: "", permissoes: [] };
    for (const operacao of [
      () => listarCargos(eu),
      () => criarCargo(eu, dados, ip),
      () => editarCargo(eu, cargoId, { ...dados, versao: "" }, ip),
      () => excluirCargo(eu, cargoId, ip),
    ]) {
      expect(await recusa(operacao)).toBe(SEM_PERMISSAO);
    }
  });

  it("mudar o prédio de unidade leva o cargo junto", async () => {
    const e = await empresa();
    const id = await pessoa(e, "Brigadista", { edificacaoId: e.sede });
    await comContexto(e.ator, (tx) =>
      tx
        .update(edificacao)
        .set({ unidadeId: e.filial })
        .where(eq(edificacao.id, e.sede)),
    );
    const [a] = await comContexto(e.ator, (tx) =>
      tx.select().from(atribuicaoCargo).where(eq(atribuicaoCargo.membroId, id)),
    );
    expect(a.unidadeId).toBe(e.filial);
  });
});
