import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { fraseDoRegistro } from "@/app/(app)/configuracoes/auditoria/frases";
import { comContexto } from "@/db/cliente";
import {
  apagarUsuarios,
  auditoriaComData,
  emailAleatorio,
  ipAleatorio,
  lerComoDono,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { moverEquipamentos } from "@/modulos/equipamentos/operacoes";
import { equipamento } from "@/modulos/equipamentos/schema";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { renomearUnidade } from "@/modulos/estrutura/unidades";
import { criarCargo, editarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import {
  criarProgramacoes,
  mudarProgramacao,
} from "@/modulos/rondas/planejamento";
import { programacao } from "@/modulos/rondas/schema";
import { ACOES } from "./catalogo";
import {
  detalharRegistro,
  exportarRegistros,
  listarAuditoria,
} from "./consulta";
import { auditoria } from "./schema";

vi.mock("server-only", () => ({}));

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

/** Uma empresa com um prédio e dois extintores (EXT-001 e EXT-002). */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Auditada",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const { id: predio } = await criarEdificacao(
    ator,
    { unidadeId: matriz.id, nome: "Sede", pavimentos: ["Térreo", "Sótão"] },
    ip,
  );
  const locais = await comContexto(contextoDe(ator), (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, predio)),
  );
  const onde = (nome: string) => locais.find((l) => l.nome === nome)?.id ?? "";
  const { ids } = await adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 2,
      codigo: "EXT-001",
      localId: onde("Térreo"),
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  return { ator, matriz, predio, ids, sotao: onde("Sótão") };
}

async function pessoa(
  dono: Ator,
  permissoes: string[],
  unidadeId: string | null = null,
) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(contextoDe(dono), async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx
      .insert(atribuicaoCargo)
      .values({ organizacaoId, membroId: m.id, cargoId, unidadeId });
  });
  return atorDe(conta.id);
}

const plantar = (
  ator: Ator,
  linhas: Partial<typeof auditoria.$inferInsert>[],
) =>
  comContexto(contextoDe(ator), (tx) =>
    tx.insert(auditoria).values(
      linhas.map((l) => ({
        organizacaoId: ator.organizacaoId,
        atorUsuarioId: ator.usuarioId,
        acao: "nc.andamento",
        ...l,
      })),
    ),
  );

const TUDO = { periodo: "tudo" };

async function todas(ator: Ator, filtros = {}) {
  const itens = [];
  let cursor: string | null = null;
  do {
    const leva: Awaited<ReturnType<typeof listarAuditoria>> =
      await listarAuditoria(ator, {
        ...TUDO,
        ...filtros,
        cursor: cursor ?? undefined,
      });
    itens.push(...leva.itens);
    cursor = leva.proximo;
  } while (cursor);
  return itens;
}

describe("quem vê a auditoria", () => {
  it("exige a permissão na empresa inteira", async () => {
    const e = await empresa();
    const sem = await pessoa(e.ator, ["brigada.ver"]);
    const soNaUnidade = await pessoa(
      e.ator,
      ["empresa.auditoria"],
      e.matriz.id,
    );
    for (const ator of [sem, soNaUnidade]) {
      await expect(listarAuditoria(ator)).rejects.toThrow("permissão");
      await expect(detalharRegistro(ator, randomUUID())).rejects.toThrow(
        "permissão",
      );
      await expect(exportarRegistros(ator, {}, ip)).rejects.toThrow(
        "permissão",
      );
    }
  }, 60_000);

  it("só com a auditoria: sem áreas, nomes, filtro nem busca de pessoa", async () => {
    const e = await empresa();
    const curioso = await pessoa(e.ator, ["empresa.auditoria"]);
    const r = await listarAuditoria(curioso, TUDO);
    expect(r.areasOcultas).toEqual([
      "Pessoas e convites",
      "Equipamentos",
      "Rondas e checklists",
      "Não-conformidades",
      "Regularização",
    ]);
    expect(r.pessoas).toBeNull();
    expect(r.itens.length).toBeGreaterThan(0);
    expect(r.itens.map((i) => i.area)).not.toContain("equipamentos");
    expect(new Set(r.itens.map((i) => i.autor.tipo))).toEqual(
      new Set(["alguem"]),
    );
    // Pedir a área escondida não a abre.
    const forcado = await listarAuditoria(curioso, {
      ...TUDO,
      area: "equipamentos",
    });
    expect(forcado.itens.map((i) => i.area)).not.toContain("equipamentos");
    await expect(
      listarAuditoria(curioso, { ...TUDO, pessoa: e.ator.membroId }),
    ).rejects.toThrow("permissão");
    const nome = await comContexto(contextoDe(e.ator), async (tx) =>
      tx.execute(sql`select name from "user" where id = ${e.ator.usuarioId}`),
    );
    expect(
      (
        await listarAuditoria(curioso, {
          ...TUDO,
          busca: String(nome.rows[0].name),
        })
      ).itens,
    ).toEqual([]);
    // O detalhe de um registro de área escondida também não abre.
    const dele = (await listarAuditoria(e.ator, TUDO)).itens.find(
      (i) => i.acao === "equipamento.adicionado",
    );
    expect(await detalharRegistro(curioso, dele?.id ?? "")).toBeNull();
    // Sem exportar.
    await expect(exportarRegistros(curioso, {}, ip)).rejects.toThrow(
      "permissão",
    );
  }, 60_000);

  it("uma empresa não vê a outra", async () => {
    const a = await empresa();
    const b = await empresa();
    const deA = await todas(a.ator);
    const deB = new Set((await todas(b.ator)).map((i) => i.id));
    expect(deA.filter((i) => deB.has(i.id))).toEqual([]);
    expect(await detalharRegistro(b.ator, deA[0].id)).toBeNull();
    // Pessoa de outra empresa (ou que saiu) volta a "Todas", só as de B.
    for (const pessoa of [a.ator.membroId, "qualquer"]) {
      const semFiltro = await listarAuditoria(b.ator);
      const r = await listarAuditoria(b.ator, { pessoa });
      expect(r.pessoaIgnorada).toBe(true);
      expect(r.itens).toEqual(semFiltro.itens);
      // No arquivo não se troca o que foi pedido.
      expect(
        (await exportarRegistros(b.ator, { pessoa }, ip)).registros,
      ).toEqual([]);
    }
    expect((await listarAuditoria(b.ator, { cursor: "x" })).itens).toEqual([]);
  }, 60_000);
});

describe("o que sai do servidor", () => {
  it("monta os campos com os nomes de hoje", async () => {
    const e = await empresa();
    await renomearUnidade(
      e.ator,
      e.matriz.id,
      { nome: "Fábrica", versao: e.matriz.versao },
      ip,
    );
    const [q] = await comContexto(contextoDe(e.ator), (tx) =>
      tx.select().from(equipamento).where(eq(equipamento.id, e.ids[0])),
    );
    await moverEquipamentos(
      e.ator,
      {
        chave: randomUUID(),
        itens: [{ id: q.id, versao: q.versao }],
        localId: e.sotao,
      },
      ip,
    );
    const itens = await todas(e.ator);
    const de = (acao: string) => itens.find((i) => i.acao === acao);
    expect(de("unidade.renomeada")?.campos).toEqual({
      de: "Matriz",
      para: "Fábrica",
    });
    expect(de("equipamento.adicionado")?.campos).toMatchObject({
      quantidade: 2,
      tipo: "extintor",
      onde: "Sede › Térreo",
    });
    expect(de("edificacao.criada")?.campos).toMatchObject({
      alvo: "Sede",
      onde: "Fábrica",
    });
    const movido = await detalharRegistro(
      e.ator,
      de("equipamento.movido")?.id ?? "",
    );
    expect(movido).toMatchObject({
      campos: { alvo: "EXT-001", para: "Sede › Sótão" },
      antes: "Sede › Térreo",
      depois: "Sede › Sótão",
      itens: [{ id: q.id, codigo: "EXT-001" }],
      destino: { tipo: "equipamento", id: q.id },
    });
  }, 60_000);

  it("a descrição do cargo não é gravada, nem sai das linhas antigas", async () => {
    const e = await empresa();
    const dados = {
      nome: "Noite",
      descricao: "segredo-da-descricao",
      permissoes: ["rondas.ver"],
    };
    const { id } = await criarCargo(e.ator, dados, ip);
    const atual = (await listarCargos(e.ator)).find((c) => c.id === id);
    await editarCargo(
      e.ator,
      id,
      { ...dados, descricao: "segredo-outro", versao: atual?.versao ?? "" },
      ip,
    );
    const gravado = await comContexto(contextoDe(e.ator), (tx) =>
      tx.select().from(auditoria).where(eq(auditoria.alvoId, id)),
    );
    expect(JSON.stringify(gravado)).not.toContain("segredo");
    // Como era gravado antes.
    await plantar(e.ator, [
      {
        acao: "cargo.editado",
        alvoId: id,
        dados: {
          antes: { nome: "Noite", descricao: "segredo-antigo", permissoes: [] },
          depois: { nome: "Noite", descricao: "segredo-novo", permissoes: [] },
        },
      },
    ]);
    const itens = await todas(e.ator, { area: "cargos" });
    expect(itens.filter((i) => i.campos.descricaoMudou)).toHaveLength(2);
    const detalhes = await Promise.all(
      itens.map((i) => detalharRegistro(e.ator, i.id)),
    );
    expect(JSON.stringify(detalhes)).not.toContain("segredo");
  }, 60_000);

  it("nada plantado em `dados` nem no IP vaza, em nenhuma ação", async () => {
    const e = await empresa();
    const S = "VAZOU-12345678909-alguem@exemplo.test";
    const dados = {
      cpf: S,
      email: S,
      cpfLiberado: S,
      descricao: S,
      motivo: S,
      observacao: S,
      texto: S,
      recado: S,
      referencia: S,
      senha: S,
      origem: S,
      conclusao: S,
      tipo: S,
      prazo: S,
      data: S,
      mes: S,
      gravidade: S,
      feitoEm: S,
      versao: S,
      quantidade: S,
      faltaram: S,
      cargoId: S,
      unidadeId: S,
      localId: S,
      responsavelId: S,
      convidadoPor: S,
      pavimentos: { [S]: [S] },
      perderamAlcance: [S],
      ids: [S],
      mudancas: {
        observacao: { antes: S, depois: S },
        referencia: { antes: S, depois: S },
        "dado.selo": { antes: S, depois: S },
        [S]: { antes: S, depois: S },
      },
      servicos: [{ prazo: S, venceEm: S, empresa: S }],
    };
    const acoes = [...Object.keys(ACOES), "coisa.nova"];
    await plantar(
      e.ator,
      acoes.map((acao) => ({
        acao,
        alvoId: e.ids[0],
        alvoTipo: S,
        dados,
        ip: S,
      })),
    );
    const itens = await todas(e.ator);
    expect(itens.length).toBeGreaterThan(acoes.length);
    const detalhes = await Promise.all(
      itens.map((i) => detalharRegistro(e.ator, i.id)),
    );
    const csv = await exportarRegistros(e.ator, TUDO, ip);
    for (const saida of [itens, detalhes, csv]) {
      const texto = JSON.stringify(saida);
      expect(texto).not.toContain("VAZOU");
      expect(texto).not.toContain(ip);
    }
    expect(itens.find((i) => i.acao === "desconhecida")).toMatchObject({
      area: null,
      campos: {},
    });
    // Com área escondida, a ação desconhecida não aparece.
    const curioso = await pessoa(e.ator, ["empresa.auditoria"]);
    expect((await todas(curioso)).map((i) => i.acao)).not.toContain(
      "desconhecida",
    );
  }, 90_000);
});

describe("o que a frase da tela recebe", () => {
  it("registros como os módulos gravam viram a frase certa", async () => {
    const e = await empresa();
    const [q] = e.ids;
    const casos: [string, Record<string, unknown>, string][] = [
      ["equipamento.retirado", { motivo: "condenado" }, "retirado de uso: "],
      [
        "equipamento.servico",
        { feitoEm: "2026-03-05", servicos: [{ prazo: "recarga" }] },
        "feito em 05/03/2026",
      ],
      [
        "justificativa.registrada",
        { equipamentoId: q, motivo: "porta_trancada" },
        "Sem acesso a EXT-001: porta trancada",
      ],
      [
        "checklist.publicado",
        { tipo: "extintor", versao: 3, criticosRetirados: ["a"] },
        "publicado, versão 3. 1 item deixou",
      ],
      [
        "programacao.criada",
        { tipo: "extintor", unidadeId: e.matriz.id, repeticao: 2 },
        "planejadas para Matriz, a cada 2 meses",
      ],
      [
        "ronda.fechada",
        {
          tipo: "extintor",
          mes: "2026-03",
          unidadeId: e.matriz.id,
          faltaram: 2,
          mesPulado: true,
        },
        "março de 2026 fechada, Matriz. 2 equipamentos sem inspeção. Ninguém",
      ],
      ["nc.concluida", { conclusao: "engano" }, "aberta por engano"],
      [
        "convite.cancelado",
        { motivo: "quem convidou foi suspenso" },
        "porque quem convidou foi suspenso",
      ],
    ];
    await plantar(
      e.ator,
      casos.map(([acao, dados]) => ({ acao, dados, alvoId: q })),
    );
    const itens = await todas(e.ator);
    for (const [acao, , trecho] of casos) {
      const item = itens.find((i) => i.acao === acao);
      expect(fraseDoRegistro(acao, item?.campos ?? {})).toContain(trecho);
    }
  }, 60_000);

  it("campo de cadastro fora da lista, ou com valor estranho, só diz que mudou", async () => {
    const e = await empresa();
    await plantar(e.ator, [
      {
        acao: "equipamento.editado",
        alvoId: e.ids[0],
        dados: {
          mudancas: {
            "dado.carga": { antes: 4, depois: 6 },
            "dado.agente": { antes: "po_abc", depois: "segredo" },
            "dado.novoCampo": { antes: "segredo", depois: "segredo" },
          },
        },
      },
    ]);
    const [item] = await todas(e.ator, { area: "equipamentos" });
    const detalhe = await detalharRegistro(e.ator, item.id);
    expect(detalhe?.mudancas).toEqual([
      { campo: "dado.carga", antes: 4, depois: 6 },
      { campo: "dado.agente", mudou: true },
      { campo: "dado.novoCampo", mudou: true },
    ]);
  }, 60_000);

  it("só oferece o botão para onde a pessoa pode ir", async () => {
    const e = await empresa();
    const leitor = await pessoa(e.ator, ["empresa.auditoria"]);
    const criada = (await todas(leitor)).find(
      (i) => i.acao === "edificacao.criada",
    );
    const doLeitor = await detalharRegistro(leitor, criada?.id ?? "");
    expect(doLeitor?.destino).toBeNull();
    const doDono = await detalharRegistro(e.ator, criada?.id ?? "");
    expect(doDono?.destino).toEqual({ tipo: "edificacao", id: e.predio });
  }, 60_000);
});

describe("Detalhes", () => {
  it("diz se o item existe, à parte do botão, só a quem vê a área", async () => {
    const e = await empresa();
    const { id: cargoId } = await criarCargo(
      e.ator,
      { nome: "Turno", descricao: "", permissoes: ["rondas.ver"] },
      ip,
    );
    await plantar(e.ator, [
      { acao: "cargo.excluido", alvoId: randomUUID() },
      { acao: "cargo.atribuido", alvoId: e.ator.membroId },
    ]);
    const leitor = await pessoa(e.ator, ["empresa.auditoria"]);
    const linhas = await todas(leitor, { area: "cargos" });
    const detalhes = await Promise.all(
      linhas.map((l) => detalharRegistro(leitor, l.id)),
    );
    const de = (acao: string) => detalhes.filter((d) => d?.acao === acao);
    const criado = de("cargo.criado").find((d) => d?.campos.alvo === "Turno");
    expect(criado).toMatchObject({ existe: true, destino: null });
    expect(de("cargo.excluido")[0]?.existe).toBe(false);
    // A pessoa do registro: sem `brigada.ver`, nem isso se diz.
    expect(de("cargo.atribuido")[0]).not.toHaveProperty("existe");
    expect(cargoId).toBeTruthy();
  }, 60_000);

  it("antes e depois prontos: datas, tipo, planejamento e outras rondas", async () => {
    const e = await empresa();
    const [{ id: sotao }] = await comContexto(contextoDe(e.ator), (tx) =>
      tx.select().from(local).where(eq(local.id, e.sotao)),
    );
    await plantar(e.ator, [
      {
        acao: "nc.prazo",
        dados: { antes: "2026-12-26", depois: "2026-12-30" },
      },
      {
        acao: "local.editado",
        alvoId: sotao,
        dados: {
          antes: { nome: "Sótão", tipo: "setor" },
          depois: { nome: "Cobertura", tipo: "area" },
        },
      },
      {
        acao: "programacao.mudada",
        dados: {
          antes: { repeticao: 1, dia: null, edificacaoIds: null },
          depois: { repeticao: 3, dia: 5, edificacaoIds: [e.predio] },
        },
      },
    ]);
    const linhas = await todas(e.ator);
    const de = async (acao: string) =>
      detalharRegistro(e.ator, linhas.find((l) => l.acao === acao)?.id ?? "");
    expect(await de("nc.prazo")).toMatchObject({
      antes: "26/12/2026",
      depois: "30/12/2026",
    });
    expect(await de("local.editado")).toMatchObject({
      antes: "Sótão, setor",
      depois: "Cobertura, área",
      destino: { tipo: "edificacao", id: e.predio },
    });
    expect(await de("programacao.mudada")).toMatchObject({
      antes: "todo mês, sem dia marcado, todos os prédios",
      depois: "a cada 3 meses, dia 5, prédios: Sede",
    });
  }, 60_000);

  it("diz as outras rondas da distribuição, e o cargo renomeado por inteiro", async () => {
    const e = await empresa();
    await criarProgramacoes(
      e.ator,
      {
        tipos: ["extintor", "hidrante"],
        unidadeId: e.matriz.id,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const rondas = await comContexto(contextoDe(e.ator), (tx) =>
      tx.execute(sql`insert into ronda
          (organizacao_id, programacao_id, unidade_id, tipo, mes, fazer_ate)
        select organizacao_id, id, unidade_id, tipo, '2020-12', '2020-12-31'
          from programacao
        returning id, tipo`),
    );
    const de = (tipo: string) =>
      String(rondas.rows.find((r) => r.tipo === tipo)?.id);
    await plantar(e.ator, [
      {
        acao: "ronda.distribuida",
        alvoId: de("extintor"),
        // Como se grava: a própria ronda vem na lista.
        dados: { rondas: [de("extintor"), de("hidrante")] },
      },
      {
        acao: "ronda.distribuida",
        alvoId: de("hidrante"),
        dados: { rondas: [de("hidrante")] },
      },
      {
        acao: "cargo.editado",
        alvoId: randomUUID(),
        dados: {
          antes: { nome: "Noite", permissoes: [] },
          depois: { nome: "Madrugada", permissoes: ["rondas.ver"] },
        },
      },
    ]);
    const linhas = await todas(e.ator);
    const detalhe = async (acao: string, alvo?: string) =>
      detalharRegistro(
        e.ator,
        linhas.find((l) => l.acao === acao && (!alvo || l.campos.de === alvo))
          ?.id ?? "",
      );
    const distribuidas = await Promise.all(
      linhas
        .filter((l) => l.acao === "ronda.distribuida")
        .map((l) => detalharRegistro(e.ator, l.id)),
    );
    // Com uma ronda só, nada a acrescentar; com duas, a outra, com o nome
    // que a frase usa.
    expect(distribuidas.map((d) => d?.notas ?? null).sort()).toEqual([
      ["Também na ronda de hidrantes e mangueiras de dezembro de 2020"],
      null,
    ]);
    expect(await detalhe("cargo.editado", "Noite")).toMatchObject({
      antes: "Noite",
      depois: "Madrugada",
      entraram: ["rondas.ver"],
    });
  }, 60_000);

  it("planejamento em que só mudou quem faz o pavimento não repete antes e depois", async () => {
    const e = await empresa();
    const igual = { repeticao: 1, dia: null, edificacaoIds: null };
    await plantar(e.ator, [
      {
        acao: "programacao.mudada",
        dados: {
          antes: igual,
          depois: { ...igual, definirPorPavimento: true },
        },
      },
    ]);
    const [linha] = await todas(e.ator, { area: "rondas" });
    const r = await detalharRegistro(e.ator, linha.id);
    expect(r).not.toHaveProperty("antes");
    expect(r).not.toHaveProperty("depois");
    expect(r?.notas).toEqual([
      "Como ficou: todo mês, sem dia marcado, todos os prédios; quem faz cada pavimento: definido por pavimento",
    ]);
  }, 60_000);

  it("mostra quem faz cada pavimento quando o antes foi gravado", async () => {
    const e = await empresa();
    const forma = { edificacaoIds: null, repeticao: 1, dia: null };
    await criarProgramacoes(
      e.ator,
      { tipos: ["extintor"], unidadeId: e.matriz.id, ...forma },
      ip,
    );
    const [p] = await comContexto(contextoDe(e.ator), (tx) =>
      tx.select().from(programacao),
    );
    await mudarProgramacao(
      e.ator,
      { id: p.id, versao: p.versao, ...forma, definirPorPavimento: true },
      ip,
    );
    const feitas = await todas(e.ator, { area: "rondas" });
    const linha = feitas.find((l) => l.acao === "programacao.mudada");
    const r = await detalharRegistro(e.ator, linha?.id ?? "");
    const resto = "todo mês, sem dia marcado, todos os prédios";
    expect(r).toMatchObject({
      antes: `${resto}; quem faz cada pavimento: cada um escolhe na hora`,
      depois: `${resto}; quem faz cada pavimento: definido por pavimento`,
    });
    expect(r).not.toHaveProperty("notas");
  }, 60_000);

  it("a busca pelo nome acha a não-conformidade de que a pessoa é responsável", async () => {
    const e = await empresa();
    await comContexto(contextoDe(e.ator), (tx) =>
      tx
        .update(membro)
        .set({ nome: "Bruno Responsavel" })
        .where(eq(membro.id, e.ator.membroId)),
    );
    await plantar(e.ator, [
      {
        acao: "nc.responsavel",
        alvoId: randomUUID(),
        dados: { responsavelId: e.ator.membroId },
      },
    ]);
    const achados = await todas(e.ator, { busca: "bruno resp" });
    expect(achados.map((i) => i.acao)).toContain("nc.responsavel");
  }, 60_000);
});

describe("lista, busca e exportação", () => {
  it("pagina por data e id: nada se perde na mesma transação", async () => {
    const e = await empresa();
    const antes = (await todas(e.ator)).length;
    await plantar(
      e.ator,
      Array.from({ length: 120 }, () => ({})),
    );
    const itens = await todas(e.ator);
    expect(itens).toHaveLength(antes + 120);
    expect(new Set(itens.map((i) => i.id)).size).toBe(itens.length);
  }, 60_000);

  it("busca por código, também em lote, e recusa CPF", async () => {
    const e = await empresa();
    const achados = await todas(e.ator, { busca: "ext-002" });
    expect(achados.map((i) => i.acao)).toEqual(["equipamento.adicionado"]);
    expect(
      (await todas(e.ator, { busca: "sede" })).map((i) => i.acao),
    ).toContain("edificacao.criada");
    expect(await todas(e.ator, { busca: "nada disto" })).toEqual([]);
    for (const cpf of [
      "123.456.789-09",
      "12345678909",
      "529.982.247/25",
      "CPF 52998224725",
      "\uff15\uff12\uff19\uff19\uff18\uff12\uff12\uff14\uff17\uff12\uff15",
      `${" ".repeat(75)}x 52998224725`,
    ]) {
      await expect(listarAuditoria(e.ator, { busca: cpf })).rejects.toThrow(
        "não usa CPF",
      );
    }
  }, 60_000);

  it("cursor e busca impossíveis não viram erro do banco", async () => {
    const e = await empresa();
    const id = randomUUID();
    for (const marca of [
      "2026-99-99 10:00:00+00",
      "2026-02-30 10:00:00+00",
      "0000-01-01 10:00:00+00",
      "2026-01-01 24:00:00+00",
      "2026-01-01 10:00:00+99",
    ]) {
      const r = await listarAuditoria(e.ator, { cursor: `${marca}|${id}` });
      expect(r.itens).toEqual([]);
    }
    expect(await todas(e.ator, { busca: "a\u0000b" })).toEqual([]);
    expect(
      await todas(e.ator, { periodo: "datas", de: "0000-01-01" }),
    ).not.toEqual([]);
  }, 60_000);

  it("um arquivo por vez em cada empresa, sem fila", async () => {
    const e = await empresa();
    const outra = await empresa();
    let soltar = () => {};
    const presa = new Promise<void>((r) => {
      soltar = r;
    });
    let pegou = () => {};
    const travada = new Promise<void>((r) => {
      pegou = r;
    });
    const gerando = comContexto(contextoDe(e.ator), async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`exportar:${e.ator.organizacaoId}`}, 0))`,
      );
      pegou();
      await presa;
    });
    await travada;
    try {
      // Recusa na hora: se esperasse a trava, o teste estouraria o tempo.
      const juntas = await Promise.allSettled(
        Array.from({ length: 20 }, () => exportarRegistros(e.ator, {}, ip)),
      );
      for (const r of juntas) {
        expect(r).toMatchObject({
          status: "rejected",
          reason: { message: expect.stringContaining("Já há um arquivo") },
        });
      }
      expect(
        (await exportarRegistros(outra.ator, {}, ip)).registros.length,
      ).toBeGreaterThan(0);
    } finally {
      soltar();
      await gerando;
    }
    const soltas = await Promise.allSettled(
      Array.from({ length: 5 }, () => exportarRegistros(e.ator, {}, ip)),
    );
    expect(soltas.some((r) => r.status === "fulfilled")).toBe(true);
    for (const r of soltas) {
      if (r.status === "rejected") {
        expect(r.reason.message).toContain("Já há um arquivo");
      }
    }
  }, 15_000);

  it("quem grava não escolhe a data nem se diz dono do banco: o banco anota", async () => {
    const e = await empresa();
    // A aplicação tenta uma linha no passado, uma no futuro, e se dizer o
    // dono. O banco põe a hora da gravação e o papel de verdade (0036).
    await comContexto(contextoDe(e.ator), async (tx) => {
      await tx.execute(sql`insert into auditoria
          (organizacao_id, acao, criado_em, gravado_por, gravado_pelo_dono)
        values
          (${e.ator.organizacaoId}, 'teste.passado', now() - interval '10 years', 'outro', true),
          (${e.ator.organizacaoId}, 'teste.antigo', '-infinity', 'outro', true),
          (${e.ator.organizacaoId}, 'teste.futuro', now() + interval '5 years', 'outro', true)`);
    });
    const [{ aplicacao }] = (
      await comContexto(contextoDe(e.ator), (tx) =>
        tx.execute<{ aplicacao: string }>(
          sql`select current_user::text as aplicacao`,
        ),
      )
    ).rows;
    const linhas = await lerComoDono<{
      acao: string;
      gravado_por: string;
      gravado_pelo_dono: boolean;
      agora: boolean;
    }>(
      `select acao, gravado_por, gravado_pelo_dono,
              criado_em between now() - interval '5 minutes' and now() as agora
         from auditoria
        where organizacao_id = $1 and acao like 'teste.%' order by acao`,
      [e.ator.organizacaoId],
    );
    expect(linhas).toEqual(
      ["teste.antigo", "teste.futuro", "teste.passado"].map((acao) => ({
        acao,
        gravado_por: aplicacao,
        gravado_pelo_dono: false,
        agora: true,
      })),
    );
    // E a linha comum, gravada pela ação de verdade, leva a mesma marca.
    const [comum] = await lerComoDono<{ gravado_pelo_dono: boolean }>(
      `select gravado_pelo_dono from auditoria
        where organizacao_id = $1 and acao not like 'teste.%' limit 1`,
      [e.ator.organizacaoId],
    );
    expect(comum.gravado_pelo_dono).toBe(false);

    // O dono escolhe a data (semente, conserto e teste), e fica marcado.
    await auditoriaComData({
      organizacaoId: e.ator.organizacaoId,
      acao: "teste.dono",
      deslocamento: "-3 days",
    });
    const [doDono] = await lerComoDono<{
      gravado_pelo_dono: boolean;
      dias: number;
    }>(
      `select gravado_pelo_dono,
              extract(day from now() - criado_em)::int as dias
         from auditoria where organizacao_id = $1 and acao = 'teste.dono'`,
      [e.ator.organizacaoId],
    );
    expect(doDono).toEqual({ gravado_pelo_dono: true, dias: 3 });
  });

  it("filtra por período, pessoa, área e ação", async () => {
    const e = await empresa();
    await auditoriaComData({
      organizacaoId: e.ator.organizacaoId,
      acao: "ronda.criada",
      deslocamento: "-2 years",
    });
    const de = async (f: Record<string, string>) =>
      (await listarAuditoria(e.ator, f)).itens.map((i) => i.acao);
    expect(await de({})).not.toContain("ronda.criada");
    expect(await de(TUDO)).toContain("ronda.criada");
    expect(await de({ ...TUDO, pessoa: "sistema" })).toEqual(["ronda.criada"]);
    expect(await de({ area: "equipamentos" })).toEqual([
      "equipamento.adicionado",
    ]);
    expect(await de({ area: "estrutura", acao: "Empresa criada" })).toEqual([
      "empresa.criada",
    ]);
    await expect(
      listarAuditoria(e.ator, {
        periodo: "datas",
        de: "2026-02-01",
        ate: "2026-01-01",
      }),
    ).rejects.toThrow("antes da final");
  }, 60_000);

  it("exportar grava o registro, sem o termo da busca, com os limites", async () => {
    const e = await empresa();
    const r = await exportarRegistros(
      e.ator,
      { busca: "EXT-001", area: "equipamentos" },
      ip,
    );
    expect(r.registros.map((x) => x.acao)).toEqual(["equipamento.adicionado"]);
    const [feito] = await todas(e.ator, { area: "auditoria" });
    expect(feito.campos).toMatchObject({ registros: 1, fim: r.fim });
    const [linha] = await comContexto(contextoDe(e.ator), (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "auditoria.exportada")),
    );
    expect(linha.dados).toMatchObject({ comBusca: true, area: "equipamentos" });
    expect(JSON.stringify(linha.dados)).not.toContain("EXT-001");

    // Mais de 12 meses: recusa, sem registrar.
    await auditoriaComData({
      organizacaoId: e.ator.organizacaoId,
      acao: "ronda.criada",
      deslocamento: "-14 months",
    });
    await expect(exportarRegistros(e.ator, TUDO, ip)).rejects.toThrow(
      "12 meses",
    );
    // Mais de 10.000: recusa, não corta.
    await comContexto(contextoDe(e.ator), (tx) =>
      tx.execute(sql`insert into auditoria (organizacao_id, acao)
        select ${e.ator.organizacaoId}, 'nc.andamento'
          from generate_series(1, 10001)`),
    );
    await expect(exportarRegistros(e.ator, {}, ip)).rejects.toThrow(
      "São muitos registros",
    );
    for (let i = 1; i < 10; i++) {
      await exportarRegistros(e.ator, { area: "equipamentos" }, ip);
    }
    await expect(
      exportarRegistros(e.ator, { area: "equipamentos" }, ip),
    ).rejects.toThrow("daqui a uma hora");
  }, 90_000);
});
