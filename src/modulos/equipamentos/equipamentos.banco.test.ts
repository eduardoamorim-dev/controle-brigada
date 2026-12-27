import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { auditoria } from "@/modulos/auditoria/schema";
import * as estrutura from "@/modulos/estrutura/acoes";
import {
  arvoreDaEdificacao,
  estruturaDaEmpresa,
} from "@/modulos/estrutura/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
  renomearEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { arquivarLocal, criarLocais } from "@/modulos/estrutura/locais";
import { local } from "@/modulos/estrutura/schema";
import {
  arquivarUnidade,
  criarUnidade,
  renomearUnidade,
} from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo, editarCargo } from "@/modulos/organizacoes/cargos";
import { suspenderPessoa } from "@/modulos/organizacoes/pessoas";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import type { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  atribuicaoCargo,
  cargoPermissao,
  edificacao,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  alcanceDaEdificacao,
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import { porPredio } from "@/modulos/painel/inicio";
import { passosDeComeco } from "@/modulos/painel/passos";
import * as acoes from "./acoes";
import {
  adicionarEquipamentos,
  editarEquipamento,
  type NovosEquipamentos,
} from "./cadastro";
import {
  edificacoesParaEquipamentos,
  equipamentosParaMarcar,
  equipamentosPorIds,
  fichaDoEquipamento,
  historicoDoEquipamento,
  listarEquipamentos,
  procurarLocais,
  proximoCodigo,
  resumoPorTipo,
  ultimaEmpresa,
} from "./consulta";
import {
  corrigirData,
  enviarParaManutencao,
  moverEquipamentos,
  registrarServico,
  retirarDeUso,
  voltarAoUso,
  voltarDaManutencao,
} from "./operacoes";
import { equipamento, equipamentoEvento, prazo } from "./schema";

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
const HOJE = "2026-12-23";
/** Para chamar as ações como essa pessoa. */
const cookies = new Map<string, string>();
let ip = "";

beforeEach(async () => {
  await aguardarEnvios();
  ip = ipAleatorio();
  requisicao.ip = ip;
  requisicao.cookie = "";
});

// Sem limpar no fim: o banco da rodada é apagado inteiro (banco-temporario.ts).
// Apagar 39 mil equipamentos um a um passava dos 60 s quando a estatística do
// banco estava velha e ele conferia as chaves pelo índice errado.
afterAll(async () => {
  await aguardarEnvios();
});

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem acesso");
  return contexto.ator;
}

/** Empresa com uma edificação, um pavimento e uma sala dentro dele. */
async function empresa() {
  const dona = await criarContaConfirmada(emailAleatorio(), SENHA);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Equipamentos",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(dona.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const predio = await novoPredio(ator, matriz.id, "Sede");
  return { ator, matriz: matriz.id, cookie: dona.cookie, ...predio };
}

async function novoPredio(ator: Ator, unidadeId: string, nome: string) {
  const { id } = await criarEdificacao(
    ator,
    { unidadeId, nome, pavimentos: ["Térreo"] },
    ip,
  );
  const locais = () =>
    comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, id)),
    );
  const [terreo] = await locais();
  await criarLocais(
    ator,
    { edificacaoId: id, paiId: terreo.id, tipo: "setor", nomes: ["Cozinha"] },
    ip,
  );
  const cozinha = (await locais()).find((l) => l.nome === "Cozinha");
  if (!cozinha) throw new Error("sem cozinha");
  return { predio: id, terreo: terreo.id, cozinha: cozinha.id };
}

/** Alguém com um cargo que vale só em uma edificação. */
async function pessoaNoPredio(
  dono: Ator,
  permissoes: string[],
  unidadeId: string,
  edificacaoId: string,
) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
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
  const ator = await atorDe(conta.id);
  cookies.set(ator.usuarioId, conta.cookie);
  return ator;
}

const extintores = (
  localId: string,
  muda: Partial<NovosEquipamentos> = {},
): NovosEquipamentos => ({
  chave: randomUUID(),
  tipo: "extintor",
  quantidade: 1,
  codigo: "EXT-001",
  localId,
  atributos: { agente: "po_abc", carga: "6" },
  ...muda,
});

const adicionar = (
  ator: Ator,
  localId: string,
  muda: Partial<NovosEquipamentos> = {},
) => adicionarEquipamentos(ator, extintores(localId, muda), ip, HOJE);

const lista = (ator: Ator, filtros = {}) =>
  listarEquipamentos(ator, "extintor", filtros, { hoje: HOJE });

async function recusa(acao: () => Promise<unknown>) {
  try {
    await acao();
  } catch (erro) {
    return (erro as RegraDeNegocio).message;
  }
  throw new Error("deveria ter recusado");
}

const versaoDe = async (ator: Ator, id: string) =>
  (await fichaDoEquipamento(ator, id, HOJE))?.versao ?? 0;

/** O total por prédio do "Por prédio", só dos que a pessoa vê equipamentos. */
const porPredioVisto = async (ator: Ator) =>
  Object.fromEntries(
    (await porPredio(ator, {}, HOJE)).flatMap((p) =>
      p.equipamentos ? [[p.id, p.equipamentos.total]] : [],
    ),
  );

describe("cadastro", () => {
  it("cria vários com prazos, histórico e uma linha de auditoria", async () => {
    const e = await empresa();
    expect((await passosDeComeco(e.ator)).equipamentos).toBe(false);
    expect(await proximoCodigo(e.ator, "extintor")).toBe("EXT-001");

    const { ids, codigos } = await adicionar(e.ator, e.cozinha, {
      quantidade: 3,
      codigo: "EXT-009",
      referencia: "Na porta",
      atributos: { agente: "co2", carga: "6" },
      prazos: { recarga: { feitoEm: "2026-01-10", venceEm: "2027-01-10" } },
      cada: [{}, { referencia: "Ao fundo", selo: "123" }],
    });
    expect(codigos).toEqual(["EXT-009", "EXT-010", "EXT-011"]);
    expect((await passosDeComeco(e.ator)).equipamentos).toBe(true);
    expect(await proximoCodigo(e.ator, "extintor")).toBe("EXT-012");

    const ficha = await fichaDoEquipamento(e.ator, ids[1], HOJE);
    expect(ficha).toMatchObject({
      codigo: "EXT-010",
      referencia: "Ao fundo",
      atributos: { agente: "co2", carga: 6, selo: "123" },
      caminho: ["Térreo", "Cozinha"],
      pior: "breve",
    });
    expect(ficha?.prazos.map((p) => [p.tipo, p.situacao])).toEqual([
      ["inspecao_co2", "sem_data"],
      ["recarga", "breve"],
      ["teste_hidrostatico", "sem_data"],
    ]);
    const historico = await historicoDoEquipamento(e.ator, ids[1]);
    expect(historico?.eventos.map((v) => v.acao)).toEqual(["cadastrado"]);
    const registros = await comContexto(e.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "equipamento.adicionado")),
    );
    expect(registros).toHaveLength(1);
  });

  it("o mesmo envio de novo não cria outra vez", async () => {
    const e = await empresa();
    const dados = extintores(e.terreo, { quantidade: 2 });
    const um = await adicionarEquipamentos(e.ator, dados, ip, HOJE);
    const dois = await adicionarEquipamentos(e.ator, dados, ip, HOJE);
    expect(dois).toEqual(um);
    expect((await lista(e.ator)).total).toBe(2);
  });

  it("código é único na empresa, sem olhar maiúscula e contando retirados", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo, { codigo: "EXT-002" });
    await retirarDeUso(
      e.ator,
      ids[0],
      { versao: 1, motivo: "condenado" },
      ip,
      HOJE,
    );
    expect(
      await recusa(() =>
        adicionar(e.ator, e.terreo, { quantidade: 3, codigo: "ext-001" }),
      ),
    ).toBe("O código EXT-002 já está em uso.");
    // Nenhum dos três entrou.
    expect((await lista(e.ator)).total).toBe(0);
    // Em outra empresa o código está livre.
    const outra = await empresa();
    await adicionar(outra.ator, outra.terreo, { codigo: "EXT-002" });
  });

  it("dois cadastros ao mesmo tempo não ficam com o mesmo código", async () => {
    const e = await empresa();
    const r = await Promise.allSettled([
      adicionar(e.ator, e.terreo),
      adicionar(e.ator, e.terreo),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("recusa o que não vale, dizendo o quê", async () => {
    const e = await empresa();
    const ruim = (muda: Partial<NovosEquipamentos>) =>
      recusa(() => adicionar(e.ator, e.terreo, muda));
    expect(await ruim({ quantidade: 51 })).toBe("Informe um número de 1 a 50.");
    expect(await ruim({ quantidade: 100_000 })).toBe(
      "Informe um número de 1 a 50.",
    );
    expect(await ruim({ codigo: " " })).toBe("Informe um código.");
    expect(await ruim({ quantidade: 2, codigo: "PORTARIA" })).toMatch(
      "terminar em número",
    );
    expect(await ruim({ localId: "" })).toBe("Escolha o local.");
    expect(await ruim({ atributos: { carga: "6" } })).toBe("Escolha o agente.");
    expect(await ruim({ prazos: { recarga: { feitoEm: "2026-12-24" } } })).toBe(
      "Esta data ainda não chegou.",
    );
    await arquivarLocal(e.ator, e.cozinha, true, ip);
    expect(await recusa(() => adicionar(e.ator, e.cozinha))).toBe(
      "Este local foi arquivado. Escolha outro.",
    );
  });

  it("a ação devolve o que foi digitado junto do erro", async () => {
    const e = await empresa();
    requisicao.cookie = e.cookie;
    const f = new FormData();
    for (const [k, v] of Object.entries({
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: "1",
      codigo: "EXT-001",
      localId: e.terreo,
      "dado.agente": "po_abc",
      "dado.carga": "6",
    })) {
      f.set(k, v);
    }
    expect(await acoes.adicionar({}, f)).toMatchObject({
      aviso: "1 extintor adicionado.",
    });
    f.set("chave", randomUUID());
    const de_novo = await acoes.adicionar({}, f);
    expect(de_novo.campos?.codigo).toMatch("já está em uso");
    expect(de_novo.valores?.codigo).toBe("EXT-001");
  });
});

describe("os seis tipos pelo formulário", () => {
  it("cadastra um de cada, com os campos do tipo", async () => {
    const e = await empresa();
    requisicao.cookie = e.cookie;
    const enviar = (tipo: string, codigo: string, dados: object) => {
      const f = new FormData();
      const campos = {
        chave: randomUUID(),
        tipo,
        codigo,
        quantidade: "1",
        localId: e.terreo,
        ...Object.fromEntries(
          Object.entries(dados).map(([k, v]) => [`dado.${k}`, v]),
        ),
      };
      for (const [k, v] of Object.entries(campos)) f.set(k, v as string);
      return acoes.adicionar({}, f);
    };
    const casos: [string, object, string[]][] = [
      [
        "extintor",
        { agente: "agua", carga: "10" },
        ["recarga", "teste_hidrostatico"],
      ],
      ["hidrante", { tipo: "parede", mangueiras: "2" }, ["ensaio_mangueira"]],
      ["hidrante", { tipo: "recalque", mangueiras: "0" }, []],
      ["iluminacao", { tipo: "bloco" }, ["bateria"]],
      ["sinalizacao", { categoria: "alerta" }, []],
      ["alarme", { tipo: "central" }, ["bateria"]],
      ["alarme", { tipo: "fumaca" }, []],
      ["rota", { tipo: "porta", antipanico: "tem" }, []],
    ];
    for (const [i, [tipo, dados, prazos]] of casos.entries()) {
      const r = await enviar(tipo, `C-${i}`, dados);
      expect(r.aviso, tipo).toMatch(/^1 .+ adicionad[oa]\.$/);
      // O recado repete o botão, com o que a pessoa escolheu no formulário.
      if (tipo === "alarme") expect(r.aviso).toBe("1 aparelho adicionado.");
      if (tipo === "rota") expect(r.aviso).toBe("1 porta adicionada.");
      const ficha = await fichaDoEquipamento(e.ator, r.ids?.[0] ?? "", HOJE);
      expect(ficha?.prazos.map((p) => p.tipo).sort(), tipo).toEqual(prazos);
    }
    const corredor = await enviar("rota", "C-98", { tipo: "corredor" });
    expect(corredor.aviso).toBe("1 rota adicionada.");
    expect([corredor.codigos, corredor.ids?.length]).toEqual([["C-98"], 1]);
    const falta = await enviar("hidrante", "C-99", { mangueiras: "1" });
    expect(falta.campos).toEqual({ "dado.tipo": "Escolha o tipo." });
  });
});

describe("tetos", () => {
  it("no máximo 100 por seleção e 20.000 na empresa", async () => {
    const e = await empresa();
    const muitos = Array.from({ length: 101 }, () => randomUUID());
    expect(
      await recusa(() =>
        registrarServico(
          e.ator,
          {
            chave: randomUUID(),
            ids: muitos,
            feitoEm: "2026-12-01",
            servicos: [{ prazo: "recarga", venceEm: "2027-12-01" }],
          },
          ip,
          HOJE,
        ),
      ),
    ).toMatch("no máximo 100");
    expect(
      await recusa(() =>
        moverEquipamentos(
          e.ator,
          {
            chave: randomUUID(),
            itens: muitos.map((id) => ({ id, versao: 1 })),
            localId: e.terreo,
          },
          ip,
        ),
      ),
    ).toMatch("no máximo 100");

    const org = e.ator.organizacaoId;
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into equipamento
        (organizacao_id, edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem, atributos, qr)
        select ${org}, ${e.predio}, ${e.terreo}, 'rota', 'T-' || n, 'T-' || n, 'T-' || n, '{}', ${org} || n
          from generate_series(1, 19999) n`),
    );
    expect(
      await recusa(() => adicionar(e.ator, e.terreo, { quantidade: 2 })),
    ).toMatch("até 20.000");
    await adicionar(e.ator, e.terreo);
  }, 60_000);
});

describe("serviço, correção e edição", () => {
  it("registra, guarda o anterior, recusa data igual ou antiga e corrige", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo, { quantidade: 2 });
    await enviarParaManutencao(e.ator, ids[0], { versao: 1 }, ip, HOJE);
    await registrarServico(
      e.ator,
      {
        chave: randomUUID(),
        ids,
        feitoEm: "2026-12-01",
        servicos: [
          { prazo: "recarga", venceEm: "2027-12-01" },
          // Não há CO₂ aqui: a inspeção não vale para nenhum.
          { prazo: "inspecao_co2", venceEm: "2027-06-01" },
        ],
        empresa: "Fogo Zero",
        voltouAoUso: true,
      },
      ip,
      HOJE,
    );
    const ficha = await fichaDoEquipamento(e.ator, ids[0], HOJE);
    expect(ficha?.situacao).toBe("em_uso");
    expect(ficha?.prazos.map((p) => p.tipo)).toEqual([
      "recarga",
      "teste_hidrostatico",
    ]);
    expect(await ultimaEmpresa(e.ator)).toBe("Fogo Zero");

    // A mesma data, por outra pessoa: trocaria o vencimento sem aviso. Um
    // item já com ela recusa o lote inteiro, como a data mais antiga.
    const colega = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    const [terceiro] = (await adicionar(e.ator, e.terreo, { codigo: "NOVO-1" }))
      .ids;
    const mesmaData = {
      chave: randomUUID(),
      ids: [terceiro, ids[0]],
      feitoEm: "2026-12-01",
      servicos: [{ prazo: "recarga", venceEm: "2028-12-01" }],
    };
    expect(
      await recusa(() => registrarServico(colega, mesmaData, ip, HOJE)),
    ).toBe(
      "EXT-001: já há uma recarga em 01/12/2026. Para acertar uma data, use Corrigir data.",
    );
    expect(await versaoDe(e.ator, terceiro)).toBe(1);
    // Só o que não tinha a data passa, e o mesmo pedido de novo também.
    const soONovo = { ...mesmaData, chave: randomUUID(), ids: [terceiro] };
    const primeiro = await registrarServico(colega, soONovo, ip, HOJE);
    expect(await registrarServico(colega, soONovo, ip, HOJE)).toEqual(primeiro);
    expect(await versaoDe(e.ator, terceiro)).toBe(2);

    const antigo = {
      chave: randomUUID(),
      ids: [ids[0]],
      feitoEm: "2026-11-01",
      servicos: [{ prazo: "recarga", venceEm: "2027-11-01" }],
    };
    expect(
      await recusa(() => registrarServico(e.ator, antigo, ip, HOJE)),
    ).toMatch("Corrigir data");

    await corrigirData(
      e.ator,
      ids[0],
      {
        prazo: "recarga",
        feitoEm: "2026-11-01",
        venceEm: "2027-11-01",
        versao: await versaoDe(e.ator, ids[0]),
      },
      ip,
      HOJE,
    );
    const historico = await historicoDoEquipamento(e.ator, ids[0]);
    expect(historico?.eventos[0]).toMatchObject({
      acao: "data_corrigida",
      dados: {
        antes: { feitoEm: "2026-12-01", venceEm: "2027-12-01" },
        depois: { feitoEm: "2026-11-01", venceEm: "2027-11-01" },
      },
    });
  });

  it("virar CO₂ cria a inspeção; deixar de ser a esconde sem apagar", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo);
    const editar = async (agente: string) =>
      editarEquipamento(
        e.ator,
        ids[0],
        {
          versao: await versaoDe(e.ator, ids[0]),
          codigo: "EXT-001",
          atributos: { agente, carga: "6" },
        },
        ip,
      );
    const tipos = async () =>
      (await fichaDoEquipamento(e.ator, ids[0], HOJE))?.prazos.map(
        (p) => p.tipo,
      );
    await editar("co2");
    expect(await tipos()).toContain("inspecao_co2");
    await editar("agua");
    expect(await tipos()).not.toContain("inspecao_co2");
    const guardados = await comContexto(e.ator, (tx) =>
      tx.select().from(prazo).where(eq(prazo.equipamentoId, ids[0])),
    );
    expect(guardados).toHaveLength(3);
  });

  it("não grava por cima do que outra pessoa mudou", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo);
    const dados = {
      versao: 1,
      codigo: "EXT-001",
      atributos: { agente: "po_abc", carga: "4" },
    };
    await editarEquipamento(e.ator, ids[0], dados, ip);
    expect(
      await recusa(() => editarEquipamento(e.ator, ids[0], dados, ip)),
    ).toMatch("mudou enquanto");
    expect(
      await recusa(() =>
        moverEquipamentos(
          e.ator,
          {
            chave: randomUUID(),
            itens: [{ id: ids[0], versao: 1 }],
            localId: e.cozinha,
          },
          ip,
        ),
      ),
    ).toMatch("mudou enquanto");
  });
});

describe("lista", () => {
  it("o mais urgente primeiro, e cada contagem é o número de linhas", async () => {
    const e = await empresa();
    const com = (codigo: string, venceEm: string | null) =>
      adicionar(e.ator, e.cozinha, {
        codigo,
        prazos: {
          recarga: { venceEm },
          teste_hidrostatico: { venceEm: venceEm && "2029-01-01" },
        },
      });
    await com("EXT-10", "2028-01-01");
    await com("EXT-9", "2028-01-01");
    await com("EXT-3", null);
    await com("EXT-4", "2027-01-05");
    await com("EXT-5", "2026-01-05");
    const { itens, contagens, total } = await lista(e.ator);
    expect(itens.map((i) => i.codigo)).toEqual([
      "EXT-5",
      "EXT-4",
      "EXT-3",
      "EXT-9",
      "EXT-10",
    ]);
    expect(total).toBe(5);
    expect(contagens).toEqual({ vencido: 1, breve: 1, sem_data: 1 });
    for (const prazoFiltrado of ["vencido", "breve", "sem_data"] as const) {
      const r = await lista(e.ator, { prazo: prazoFiltrado });
      expect(r.total).toBe(contagens[prazoFiltrado]);
      expect(r.itens).toHaveLength(r.total);
    }
    expect((await lista(e.ator, { prazo: "em_dia" })).total).toBe(2);
    expect((await lista(e.ator, { busca: "ext-1" })).total).toBe(1);
    expect((await lista(e.ator, { busca: "%" })).total).toBe(0);
    expect((await lista(e.ator, { localId: e.terreo })).total).toBe(5);
    expect((await lista(e.ator, { situacao: "retirado" })).total).toBe(0);
    const [extintor] = await resumoPorTipo(e.ator, {}, HOJE);
    expect(extintor).toMatchObject({ tipo: "extintor", emUso: 5, vencido: 1 });
  });
});

describe("grupos da lista", () => {
  it("no trigésimo dia ainda vence em breve, na conta e na linha", async () => {
    const e = await empresa();
    const com = (codigo: string, venceEm: string) =>
      adicionar(e.ator, e.terreo, {
        codigo,
        prazos: {
          recarga: { venceEm },
          teste_hidrostatico: { venceEm: "2029-01-01" },
        },
      });
    // Exatos 30 dias depois de HOJE, e 31.
    await com("EXT-30", "2027-01-22");
    await com("EXT-31", "2027-01-23");

    const todos = await lista(e.ator);
    expect(todos.itens.map((i) => [i.codigo, i.grupo])).toEqual([
      ["EXT-30", "breve"],
      ["EXT-31", "em_dia"],
    ]);
    expect(todos.grupos).toMatchObject({ breve: 1, em_dia: 1 });
    expect(todos.contagens.breve).toBe(1);
    expect((await lista(e.ator, { prazo: "breve" })).total).toBe(1);
    expect((await lista(e.ator, { prazo: "em_dia" })).total).toBe(1);
    const [extintor] = await resumoPorTipo(e.ator, {}, HOJE);
    expect(extintor.breve).toBe(1);
  });

  it("cada um em um grupo só, e o total sem filtro é o do alcance", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const com = (
      localId: string,
      codigo: string,
      recarga: string | null,
      teste: string | null,
    ) =>
      adicionar(e.ator, localId, {
        codigo,
        prazos: {
          recarga: { venceEm: recarga },
          teste_hidrostatico: { venceEm: teste },
        },
      });
    // Vencido e sem data ao mesmo tempo: conta nos dois atalhos, em um grupo.
    await com(e.terreo, "EXT-1", "2026-01-05", null);
    await com(e.terreo, "EXT-2", "2027-01-05", "2029-01-01");
    await com(e.terreo, "EXT-3", "2028-01-01", "2029-01-01");
    await com(anexo.terreo, "EXT-4", null, null);

    const todos = await lista(e.ator);
    expect(todos.contagens).toEqual({ vencido: 1, breve: 1, sem_data: 2 });
    expect(todos.grupos).toEqual({
      vencido: 1,
      breve: 1,
      sem_data: 1,
      em_dia: 1,
      sem_prazo: 0,
    });
    expect(todos.itens.map((i) => i.grupo)).toEqual([
      "vencido",
      "breve",
      "sem_data",
      "em_dia",
    ]);
    expect([todos.total, todos.totalSemFiltro]).toEqual([4, 4]);

    const comPrazo = await lista(e.ator, { prazo: "sem_data" });
    expect(comPrazo.grupos).toMatchObject({ vencido: 1, sem_data: 1 });
    expect([comPrazo.total, comPrazo.totalSemFiltro]).toEqual([2, 4]);
    const daBusca = await lista(e.ator, {
      busca: "ext-3",
      edificacaoId: e.predio,
    });
    expect([daBusca.total, daBusca.totalSemFiltro]).toEqual([1, 4]);

    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver"],
      e.matriz,
      e.predio,
    );
    const dele = await lista(zelador);
    expect([dele.total, dele.totalSemFiltro]).toEqual([3, 3]);
    expect(dele.grupos.sem_data).toBe(0);
    const fora = await lista(zelador, { edificacaoId: anexo.predio });
    expect([fora.total, fora.totalSemFiltro]).toEqual([0, 3]);

    // Retirado não conta prazo, e o total sem filtro é o dos retirados.
    const [um] = todos.itens;
    await retirarDeUso(
      e.ator,
      um.id,
      { versao: um.versao, motivo: "condenado" },
      ip,
      HOJE,
    );
    const retirados = await lista(e.ator, { situacao: "retirado" });
    expect([retirados.total, retirados.totalSemFiltro]).toEqual([1, 1]);
    expect(retirados.grupos.sem_prazo).toBe(1);
    expect((await lista(e.ator)).totalSemFiltro).toBe(3);
  });
});

describe("todos os tipos, marcar e procurar local", () => {
  it("sem tipo, um grupo não volta e as contas batem com os cartões", async () => {
    const e = await empresa();
    const extintor = (codigo: string, recarga: string) =>
      adicionar(e.ator, e.terreo, {
        codigo,
        prazos: {
          recarga: { venceEm: recarga },
          teste_hidrostatico: { venceEm: "2029-01-01" },
        },
      });
    await extintor("EXT-1", "2028-01-01");
    await extintor("EXT-2", "2026-01-05");
    const sem = (tipo: "sinalizacao" | "iluminacao", codigo: string) =>
      adicionar(e.ator, e.terreo, {
        tipo,
        codigo,
        atributos:
          tipo === "sinalizacao" ? { categoria: "alerta" } : { tipo: "bloco" },
      });
    await sem("sinalizacao", "AAA-1");
    await sem("iluminacao", "ZZZ-1");

    const todos = await listarEquipamentos(e.ator, null, {}, { hoje: HOJE });
    expect(todos.itens.map((i) => [i.codigo, i.grupo])).toEqual([
      ["EXT-2", "vencido"],
      ["ZZZ-1", "sem_data"],
      ["EXT-1", "em_dia"],
      ["AAA-1", "sem_prazo"],
    ]);
    expect([todos.total, todos.totalSemFiltro]).toEqual([4, 4]);
    const cartoes = await resumoPorTipo(e.ator, {}, HOJE);
    let soma = 0;
    for (const cartao of cartoes) {
      const dele = await listarEquipamentos(e.ator, cartao.tipo);
      expect(dele.totalSemFiltro, cartao.tipo).toBe(
        cartao.emUso + cartao.manutencao,
      );
      soma += dele.totalSemFiltro;
    }
    expect(soma).toBe(todos.totalSemFiltro);

    requisicao.cookie = e.cookie;
    expect(await acoes.listarMaisEquipamentos("todos", {})).toMatchObject({
      total: 4,
    });
    expect(await acoes.listarMaisEquipamentos("outro", {})).toBeNull();
    expect(await acoes.marcarDoFiltro("outro", {})).toBeNull();
    const ids = todos.itens.map((i) => i.id);
    expect(await acoes.equipamentosPorIds("todos", ids)).toHaveLength(4);
  });

  it("marca só o que a pessoa pode pôr em lote, até 100", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    for (const [n, codigo] of [
      [50, "A-001"],
      [50, "B-001"],
      [3, "C-001"],
    ] as const) {
      await adicionar(e.ator, e.terreo, { quantidade: n, codigo });
    }
    await adicionar(e.ator, anexo.terreo, { codigo: "D-001" });

    const marcar = (ator: Ator, filtros = {}) =>
      equipamentosParaMarcar(ator, "extintor", filtros, { hoje: HOJE });
    const todos = await marcar(e.ator);
    expect([todos.itens.length, todos.total, todos.passouDoTeto]).toEqual([
      100,
      104,
      true,
    ]);
    const pagina = await lista(e.ator);
    // A lista traz a última inspeção a mais; o resto do item é o mesmo.
    expect(todos.itens.slice(0, pagina.itens.length)).toEqual(
      pagina.itens.map(({ ultimaInspecao: _, ...item }) => item),
    );
    const busca = await marcar(e.ator, { busca: "c-0" });
    expect([busca.total, busca.passouDoTeto]).toEqual([3, false]);

    // Vê os dois prédios, mas só edita o anexo: o resto recusaria o lote.
    const pessoa = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      anexo.predio,
    );
    const dela = await marcar(pessoa);
    expect(dela.itens.map((i) => i.codigo)).toEqual(["D-001"]);
    const soVe = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver"],
      e.matriz,
      e.predio,
    );
    expect((await marcar(soVe)).total).toBe(0);
    const outra = await empresa();
    expect((await marcar(outra.ator)).total).toBe(0);

    const [um] = dela.itens;
    await retirarDeUso(
      e.ator,
      um.id,
      { versao: um.versao, motivo: "condenado" },
      ip,
      HOJE,
    );
    expect((await marcar(pessoa)).total).toBe(0);
    expect((await marcar(e.ator, { situacao: "retirado" })).total).toBe(0);
  });

  it("nos grupos sem data e sem prazo, os tipos saem na ordem das abas", async () => {
    const e = await empresa();
    const casos = [
      ["rota", "A-1", { tipo: "corredor" }],
      ["alarme", "B-1", { tipo: "fumaca" }],
      ["sinalizacao", "C-1", { categoria: "alerta" }],
      ["hidrante", "D-1", { tipo: "recalque", mangueiras: "0" }],
    ] as const;
    const ids: string[] = [];
    for (const [tipo, codigo, atributos] of casos) {
      const r = await adicionar(e.ator, e.terreo, { tipo, codigo, atributos });
      ids.push(...r.ids);
    }
    const abas = ["hidrante", "sinalizacao", "alarme", "rota"];
    const todos = await listarEquipamentos(e.ator, null);
    expect(todos.itens.map((i) => i.tipo)).toEqual(abas);
    const porIds = await equipamentosPorIds(e.ator, null, ids);
    expect(porIds.map((i) => i.tipo)).toEqual(abas);
  });

  it("a permissão de cada item é a mesma de perguntar ao banco", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const longe = await novoPredio(e.ator, filial, "Longe");
    for (const [i, onde] of [e, anexo, longe].entries()) {
      await adicionar(e.ator, onde.terreo, { codigo: `EXT-${i + 1}` });
    }
    const de = (permissoes: string[], unidadeId: string, predio: string) =>
      pessoaNoPredio(
        e.ator,
        ["equipamentos.ver", ...permissoes],
        unidadeId,
        predio,
      );
    const perfis: Record<string, Ator> = {
      dona: e.ator,
      soVe: await de([], e.matriz, e.predio),
      edita: await de(["equipamentos.editar"], e.matriz, anexo.predio),
      retira: await de(["equipamentos.excluir"], filial, longe.predio),
      etiqueta: await de(["equipamentos.etiquetas"], e.matriz, e.predio),
    };
    // Um cargo na unidade, outro em um prédio de outra: os dois alcances juntos.
    perfis.misto = {
      ...perfis.soVe,
      concessoes: [
        ...perfis.edita.concessoes.map((c) => ({ ...c, edificacaoId: null })),
        ...perfis.etiqueta.concessoes,
        ...perfis.retira.concessoes,
      ],
    };
    // Editar na empresa inteira e não etiquetar em lugar nenhum: um dos lados
    // do "ou" fica sem condição, e não pode sumir.
    perfis.geral = {
      ...perfis.soVe,
      concessoes: [
        ...perfis.soVe.concessoes,
        {
          permissao: "equipamentos.editar",
          unidadeId: null,
          edificacaoId: null,
        },
      ],
    };
    const marcados: Record<string, string[]> = {};
    for (const [nome, ator] of Object.entries(perfis)) {
      const { itens } = await listarEquipamentos(ator, "extintor");
      expect(itens.length, nome).toBeGreaterThan(0);
      for (const item of itens) {
        const ali = await alcanceDaEdificacao(ator, item.edificacao.id);
        if (!ali) throw new Error("sem alcance");
        expect(
          [item.podeEditar, item.podeRetirar, item.podeEtiquetar],
          `${nome} ${item.codigo}`,
        ).toEqual(
          (["editar", "excluir", "etiquetas"] as const).map((acao) =>
            pode(ator, `equipamentos.${acao}`, ali),
          ),
        );
      }
      const m = await equipamentosParaMarcar(ator, null);
      expect(m.total, nome).toBe(m.itens.length);
      marcados[nome] = m.itens.map((i) => i.codigo);
      expect(marcados[nome], nome).toEqual(
        itens
          .filter((i) => i.podeEditar || i.podeEtiquetar)
          .map((i) => i.codigo),
      );
    }
    expect(marcados).toMatchObject({
      dona: ["EXT-1", "EXT-2", "EXT-3"],
      soVe: [],
      edita: ["EXT-2"],
      retira: [],
      etiqueta: ["EXT-1"],
      misto: ["EXT-1", "EXT-2"],
      geral: ["EXT-1", "EXT-2", "EXT-3"],
    });
    // Marcar não dá permissão: mover continua recusando o que não se edita.
    const [dele] = (await equipamentosParaMarcar(perfis.etiqueta, null)).itens;
    await recusa(() =>
      moverEquipamentos(
        perfis.etiqueta,
        {
          chave: randomUUID(),
          itens: [{ id: dele.id, versao: dele.versao }],
          localId: e.cozinha,
        },
        ip,
      ),
    );
  });

  it("o Por prédio conta só o que a pessoa vê, sem os retirados", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const vazio = await novoPredio(e.ator, e.matriz, "Vazio");
    await adicionar(e.ator, e.terreo, { quantidade: 3, codigo: "A-01" });
    const { ids } = await adicionar(e.ator, anexo.terreo, {
      quantidade: 2,
      codigo: "B-01",
    });
    await enviarParaManutencao(e.ator, ids[0], { versao: 1 }, ip);
    await retirarDeUso(
      e.ator,
      ids[1],
      { versao: 1, motivo: "condenado" },
      ip,
      HOJE,
    );
    expect(await porPredioVisto(e.ator)).toEqual({
      [e.predio]: 3,
      // Em manutenção conta; o retirado, não.
      [anexo.predio]: 1,
      [vazio.predio]: 0,
    });
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver"],
      e.matriz,
      anexo.predio,
    );
    expect(await porPredioVisto(zelador)).toEqual({
      [anexo.predio]: 1,
    });
    // Vê a estrutura do prédio, mas não os equipamentos: sem número.
    const semVer = await pessoaNoPredio(
      e.ator,
      ["rondas.ver"],
      e.matriz,
      e.predio,
    );
    expect(await porPredioVisto(semVer)).toEqual({});
    const outra = await empresa();
    expect(await porPredioVisto(outra.ator)).toEqual({
      [outra.predio]: 0,
    });
  });

  it("pessoa suspensa: a permissão por item não muda de caminho", async () => {
    const e = await empresa();
    await adicionar(e.ator, e.terreo);
    const pessoa = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    await suspenderPessoa(e.ator, pessoa.membroId, ip);
    // Suspensa, não entra mais: o pedido seguinte nem chega a ter um ator.
    expect(await carregarContextoDaEmpresa(pessoa.usuarioId)).toBeNull();
    // Para um ator lido antes, os dois caminhos respondem o mesmo.
    // PROVISÓRIO: quem já tinha o ator na mão ainda lê, até o pedido acabar.
    const [item] = (await lista(pessoa)).itens;
    expect([item.codigo, item.podeEditar]).toEqual(["EXT-001", true]);
    const ali = await alcanceDaEdificacao(pessoa, item.edificacao.id);
    if (!ali) throw new Error("sem alcance");
    expect(item.podeEditar).toBe(pode(pessoa, "equipamentos.editar", ali));
    expect(item.podeEtiquetar).toBe(
      pode(pessoa, "equipamentos.etiquetas", ali),
    );
  });

  it("suspensa numa empresa e ativa em outra: só a outra responde", async () => {
    const a = await empresa();
    const b = await empresa();
    await adicionar(a.ator, a.terreo, { codigo: "DE-A" });
    await adicionar(b.ator, b.terreo, { codigo: "DE-B" });
    const ver = ["equipamentos.ver", "equipamentos.editar"];
    const emA = await pessoaNoPredio(a.ator, ver, a.matriz, a.predio);
    // A mesma conta, também na outra empresa.
    const { id: cargoId } = await criarCargo(
      b.ator,
      { nome: "Visita", descricao: "", permissoes: ver },
      ip,
    );
    const { organizacaoId } = b.ator;
    await comContexto(b.ator, async (tx) => {
      const [m] = await tx
        .insert(membro)
        .values({ organizacaoId, usuarioId: emA.usuarioId })
        .returning();
      await tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: b.matriz,
        edificacaoId: b.predio,
      });
    });
    await suspenderPessoa(a.ator, emA.membroId, ip);

    const emB = await atorDe(emA.usuarioId);
    expect(emB.organizacaoId).toBe(organizacaoId);
    const [item, ...resto] = (await lista(emB)).itens;
    expect([item.codigo, resto.length]).toEqual(["DE-B", 0]);
    expect(await alcanceDaEdificacao(emB, a.predio)).toBeNull();
    const ali = await alcanceDaEdificacao(emB, item.edificacao.id);
    if (!ali) throw new Error("sem alcance");
    expect(item.podeEditar).toBe(pode(emB, "equipamentos.editar", ali));
    expect(await porPredioVisto(emB)).toEqual({
      [b.predio]: 1,
    });
  });

  it("a árvore lida junto não passa de uma empresa nem de um cargo a outro", async () => {
    const a = await empresa();
    const b = await empresa();
    await arquivarLocal(a.ator, a.cozinha, true, ip);
    const soVe = await pessoaNoPredio(
      a.ator,
      ["equipamentos.ver"],
      a.matriz,
      a.predio,
    );
    const ver = (quem: Ator) =>
      arvoreDaEdificacao(quem, a.predio, { arquivados: true });
    const sozinhos = [await ver(a.ator), await ver(soVe)];
    expect(sozinhos[0]).not.toEqual(sozinhos[1]);
    // Pedidos no mesmo instante dividem a leitura, seja quem for o primeiro.
    expect(await Promise.all([ver(a.ator), ver(soVe)])).toEqual(sozinhos);
    expect(await Promise.all([ver(soVe), ver(a.ator)])).toEqual(
      [...sozinhos].reverse(),
    );
    // O id vem do endereço: o de outra empresa não acha a leitura em curso.
    expect(await Promise.all([ver(a.ator), ver(b.ator)])).toEqual([
      sozinhos[0],
      null,
    ]);
    expect(await Promise.all([ver(b.ator), ver(a.ator)])).toEqual([
      null,
      sozinhos[0],
    ]);
  });

  /**
   * Grava um setor e relê, com outras leituras do mesmo pedido em curso.
   * Devolve em quantas vezes a releitura veio sem o que acabou de gravar.
   */
  async function relidasVelhas(
    ator: Ator,
    predio: string,
    paiId: string,
    achou: (nome: string) => Promise<boolean>,
    outra: () => Promise<unknown>,
  ) {
    let velhas = 0;
    for (let i = 0; i < 200; i++) {
      const nome = `Novo-${i}-fim`;
      let gravou = false;
      // Sempre há uma leitura começada antes de a gravação terminar.
      const emVolta = [0, 1, 2].map(async () => {
        while (!gravou) await outra();
      });
      await criarLocais(
        ator,
        { edificacaoId: predio, paiId, tipo: "setor", nomes: [nome] },
        ip,
      );
      gravou = true;
      if (!(await achou(nome))) velhas++;
      await Promise.all(emVolta);
    }
    return velhas;
  }

  it("quem grava e relê a árvore vê o que gravou", async () => {
    const e = await empresa();
    const ler = () => arvoreDaEdificacao(e.ator, e.predio);
    const velhas = await relidasVelhas(
      e.ator,
      e.predio,
      e.terreo,
      async (nome) => JSON.stringify(await ler()).includes(nome),
      ler,
    );
    expect(velhas).toBe(0);
  }, 240_000);

  it("quem grava e procura o local acha o que gravou", async () => {
    const e = await empresa();
    const velhas = await relidasVelhas(
      e.ator,
      e.predio,
      e.terreo,
      async (nome) => (await procurarLocais(e.ator, nome)).locais.length === 1,
      () => procurarLocais(e.ator, ""),
    );
    expect(velhas).toBe(0);
  }, 240_000);

  it("mudar unidade, prédio ou local também aparece na releitura", async () => {
    const e = await empresa();
    let velhas = 0;
    const gravarERler = async (
      gravar: (i: number) => Promise<unknown>,
      ler: () => Promise<unknown>,
      achou: (lido: unknown, i: number) => boolean,
    ) => {
      for (let i = 0; i < 30; i++) {
        let gravou = false;
        const emVolta = [0, 1, 2].map(async () => {
          while (!gravou) await ler();
        });
        await gravar(i);
        gravou = true;
        if (!achou(await ler(), i)) velhas++;
        await Promise.all(emVolta);
      }
    };
    const arvore = () => arvoreDaEdificacao(e.ator, e.predio);
    const nomes = async () => {
      const lido = await arvore();
      if (!lido) throw new Error("sem árvore");
      return lido;
    };
    const tem = (lido: unknown, nome: string) =>
      JSON.stringify(lido).includes(`"${nome}"`);
    await gravarERler(
      async (i) => {
        const { unidade } = await nomes();
        await renomearUnidade(
          e.ator,
          e.matriz,
          { nome: `Unidade ${i}`, versao: unidade.versao },
          ip,
        );
      },
      arvore,
      (lido, i) => tem(lido, `Unidade ${i}`),
    );
    await gravarERler(
      async (i) => {
        const { edificacao } = await nomes();
        await renomearEdificacao(
          e.ator,
          e.predio,
          { nome: `Predio ${i}`, versao: edificacao.versao },
          ip,
        );
      },
      arvore,
      (lido, i) => tem(lido, `Predio ${i}`),
    );
    await gravarERler(
      (i) => arquivarLocal(e.ator, e.cozinha, i % 2 === 0, ip),
      async () => (await procurarLocais(e.ator, "cozinha")).locais.length,
      (quantos, i) => quantos === (i % 2 === 0 ? 0 : 1),
    );
    expect(velhas).toBe(0);
  }, 240_000);

  it("o id do prédio em maiúsculas traz a mesma árvore", async () => {
    const e = await empresa();
    const certa = await arvoreDaEdificacao(e.ator, e.predio);
    const juntas = await Promise.all(
      [e.predio.toUpperCase(), e.predio].map((id) =>
        arvoreDaEdificacao(e.ator, id),
      ),
    );
    expect(juntas).toEqual([certa, certa]);
  });

  it("procura local sem acento, no caminho inteiro e só no alcance", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const achar = async (ator: Ator, texto: string) =>
      (await procurarLocais(ator, texto)).locais.map((l) =>
        [l.edificacao, ...l.caminho].join(" > "),
      );
    // Sem texto, na ordem da estrutura.
    expect(await achar(e.ator, "")).toEqual([
      "Sede > Térreo",
      "Sede > Térreo > Cozinha",
      "Anexo > Térreo",
      "Anexo > Térreo > Cozinha",
    ]);
    expect(await achar(e.ator, "TERREO anexo")).toEqual([
      "Anexo > Térreo",
      "Anexo > Térreo > Cozinha",
    ]);
    expect(await achar(e.ator, "sede cozinha")).toEqual([
      "Sede > Térreo > Cozinha",
    ]);

    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      anexo.predio,
    );
    expect(await achar(zelador, "cozinha")).toEqual([
      "Anexo > Térreo > Cozinha",
    ]);
    // Sem a permissão pedida, nada.
    expect((await procurarLocais(zelador, "", "excluir")).locais).toEqual([]);
    const outra = await empresa();
    expect(await achar(outra.ator, "anexo")).toEqual([]);

    await criarLocais(
      e.ator,
      {
        edificacaoId: e.predio,
        paiId: e.terreo,
        tipo: "setor",
        nomes: Array.from({ length: 25 }, (_, i) => `Sala ${i + 1}`),
      },
      ip,
    );
    const salas = await procurarLocais(e.ator, "sala");
    expect([salas.locais.length, salas.temMais]).toEqual([20, true]);

    // Quem busca junto divide a leitura, e cada um recebe o seu corte, seja
    // quem for o primeiro a pedir.
    for (const ordem of [
      [zelador, e.ator],
      [e.ator, zelador],
    ]) {
      const juntos = await Promise.all(
        ordem.map((quem) => achar(quem, "cozinha")),
      );
      expect(juntos[ordem.indexOf(zelador)]).toEqual([
        "Anexo > Térreo > Cozinha",
      ]);
      expect(juntos[ordem.indexOf(e.ator)]).toEqual([
        "Sede > Térreo > Cozinha",
        "Anexo > Térreo > Cozinha",
      ]);
    }
    requisicao.cookie = e.cookie;
    expect(await acoes.procurarLocais({ toString: 1 } as never)).toMatchObject({
      temMais: true,
    });

    // O que está dentro de um arquivado não aparece: o servidor o recusaria.
    await arquivarLocal(e.ator, anexo.terreo, true, ip);
    expect(await achar(e.ator, "anexo")).toEqual([]);
  });
});

describe("alcance e isolamento", () => {
  it("quem cuida de um prédio não vê nem mexe no outro", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const meu = await adicionar(e.ator, e.terreo);
    const dele = await adicionar(e.ator, anexo.terreo, { codigo: "EXT-002" });
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    expect((await lista(zelador)).itens.map((i) => i.id)).toEqual(meu.ids);
    expect(await fichaDoEquipamento(zelador, dele.ids[0], HOJE)).toBeNull();
    expect(await historicoDoEquipamento(zelador, dele.ids[0])).toBeNull();
    expect(
      (await edificacoesParaEquipamentos(zelador)).map((p) => p.id),
    ).toEqual([e.predio]);
    // Um fora do alcance recusa o lote todo.
    const servico = {
      chave: randomUUID(),
      ids: [meu.ids[0], dele.ids[0]],
      feitoEm: "2026-12-01",
      servicos: [{ prazo: "recarga", venceEm: "2027-12-01" }],
    };
    expect(
      await recusa(() => registrarServico(zelador, servico, ip, HOJE)),
    ).toMatch("não está mais disponível");
    expect((await fichaDoEquipamento(e.ator, meu.ids[0], HOJE))?.versao).toBe(
      1,
    );
    // Nem cadastra nem manda para lá.
    await recusa(() => adicionar(zelador, anexo.terreo, { codigo: "EXT-003" }));
    await recusa(() =>
      moverEquipamentos(
        zelador,
        {
          chave: randomUUID(),
          itens: [{ id: meu.ids[0], versao: 1 }],
          localId: anexo.terreo,
        },
        ip,
      ),
    );
    // Retirar pede a permissão de retirar.
    await recusa(() =>
      retirarDeUso(zelador, meu.ids[0], { versao: 1, motivo: "engano" }, ip),
    );
  });

  it("uma empresa não alcança nada da outra", async () => {
    const a = await empresa();
    const b = await empresa();
    const { ids } = await adicionar(a.ator, a.terreo);
    expect((await lista(b.ator)).total).toBe(0);
    expect((await passosDeComeco(b.ator)).equipamentos).toBe(false);
    expect(await fichaDoEquipamento(b.ator, ids[0], HOJE)).toBeNull();
    await recusa(() => adicionar(b.ator, a.terreo));
    await recusa(() => enviarParaManutencao(b.ator, ids[0], { versao: 1 }, ip));
    for (const tabela of [equipamento, prazo, equipamentoEvento]) {
      const vistas = await comContexto(b.ator, (tx) =>
        tx.select().from(tabela),
      );
      expect(vistas).toHaveLength(0);
      // Apagar é proibido no banco.
      await expect(
        comContexto(a.ator, (tx) => tx.delete(tabela)),
      ).rejects.toThrow();
    }
    // O banco não deixa apontar para o local de outra empresa.
    await expect(
      comContexto(a.ator, (tx) =>
        tx
          .update(equipamento)
          .set({ localId: b.terreo, edificacaoId: b.predio })
          .where(eq(equipamento.id, ids[0])),
      ),
    ).rejects.toThrow();
  });
});

describe("mover, manutenção, retirada e arquivamento", () => {
  it("move, volta da manutenção, retira e volta ao uso", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo, { referencia: "Porta" });
    const id = ids[0];
    const itens = async () => [{ id, versao: await versaoDe(e.ator, id) }];
    expect(
      await recusa(async () =>
        moverEquipamentos(
          e.ator,
          { chave: randomUUID(), itens: await itens(), localId: e.terreo },
          ip,
        ),
      ),
    ).toBe("Ele já está neste local.");
    await moverEquipamentos(
      e.ator,
      { chave: randomUUID(), itens: await itens(), localId: e.cozinha },
      ip,
    );
    expect((await fichaDoEquipamento(e.ator, id, HOJE))?.referencia).toBeNull();
    await enviarParaManutencao(
      e.ator,
      id,
      { versao: await versaoDe(e.ator, id) },
      ip,
      HOJE,
    );
    await voltarDaManutencao(
      e.ator,
      id,
      { versao: await versaoDe(e.ator, id) },
      ip,
    );
    const retirar = async (motivo: string) =>
      retirarDeUso(
        e.ator,
        id,
        { versao: await versaoDe(e.ator, id), motivo },
        ip,
        HOJE,
      );
    expect(await recusa(() => retirar("outro"))).toBe("Conte o motivo.");
    expect(await recusa(() => retirar(""))).toBe("Escolha o motivo.");
    await retirar("vendido");
    expect((await lista(e.ator)).total).toBe(0);
    expect((await lista(e.ator, { situacao: "retirado" })).total).toBe(1);
    await arquivarLocal(e.ator, e.cozinha, true, ip);
    expect(
      await recusa(async () =>
        voltarAoUso(e.ator, id, { versao: await versaoDe(e.ator, id) }, ip),
      ),
    ).toMatch("arquivado");
    await voltarAoUso(
      e.ator,
      id,
      { versao: await versaoDe(e.ator, id), localId: e.terreo },
      ip,
    );
    expect((await lista(e.ator)).total).toBe(1);
  });

  it("não arquiva local, edificação nem unidade com equipamento em uso", async () => {
    const e = await empresa();
    // Outra unidade, para a Matriz poder ser arquivada.
    await criarUnidade(e.ator, "Filial", ip);
    const { ids } = await adicionar(e.ator, e.cozinha);
    const tentativas = [
      () => arquivarLocal(e.ator, e.terreo, true, ip),
      () => arquivarEdificacao(e.ator, e.predio, true, ip),
      () => arquivarUnidade(e.ator, e.matriz, true, ip),
    ];
    for (const t of tentativas) {
      expect(await recusa(t)).toMatch("em uso. Mova ou retire");
    }
    await retirarDeUso(e.ator, ids[0], { versao: 1, motivo: "engano" }, ip);
    await arquivarLocal(e.ator, e.terreo, true, ip);
    await arquivarEdificacao(e.ator, e.predio, true, ip);
    const restou = await comContexto(e.ator, (tx) =>
      tx
        .select({ arquivado: edificacao.arquivadoEm })
        .from(edificacao)
        .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
        .where(eq(edificacao.id, e.predio)),
    );
    expect(restou[0].arquivado).not.toBeNull();
  });
});

describe("o que a revisão pediu", () => {
  const cozinhaPara = (localId: string, ids: string[], versao: number) => ({
    chave: randomUUID(),
    itens: ids.map((id) => ({ id, versao })),
    localId,
  });

  it("o histórico de mover diz o prédio e a unidade, e repetir não duplica", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const { ids } = await adicionar(e.ator, e.terreo);
    const envio = cozinhaPara(anexo.terreo, ids, 1);
    const um = await moverEquipamentos(e.ator, envio, ip);
    expect(um.onde).toBe("Térreo, Anexo");
    expect(await moverEquipamentos(e.ator, envio, ip)).toMatchObject({
      codigos: um.codigos,
    });
    const historico = await historicoDoEquipamento(e.ator, ids[0]);
    expect(historico?.eventos.map((v) => v.acao)).toEqual([
      "movido",
      "cadastrado",
    ]);
    expect(historico?.eventos[0].dados).toEqual({
      de: { unidade: "Matriz", edificacao: "Sede", caminho: ["Térreo"] },
      para: { unidade: "Matriz", edificacao: "Anexo", caminho: ["Térreo"] },
      // Os ids vão junto: a ronda que fecha depois não casa por nome.
      deLocalId: e.terreo,
      paraLocalId: anexo.terreo,
      deEdificacaoId: expect.any(String),
      paraEdificacaoId: expect.any(String),
    });
  });

  it("repetir o registro de serviço não duplica o histórico", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo);
    const envio = {
      chave: randomUUID(),
      ids,
      feitoEm: "2026-12-01",
      servicos: [{ prazo: "recarga", venceEm: "2027-12-01" }],
    };
    await registrarServico(e.ator, envio, ip, HOJE);
    await registrarServico(e.ator, envio, ip, HOJE);
    const historico = await historicoDoEquipamento(e.ator, ids[0]);
    expect(historico?.eventos).toHaveLength(2);
  });

  it("voltar ao uso em outro prédio limpa a referência e registra", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const { ids } = await adicionar(e.ator, e.terreo, { referencia: "Porta" });
    await retirarDeUso(
      e.ator,
      ids[0],
      { versao: 1, motivo: "engano" },
      ip,
      HOJE,
    );
    await arquivarLocal(e.ator, e.terreo, true, ip);
    await voltarAoUso(
      e.ator,
      ids[0],
      { versao: 2, localId: anexo.cozinha },
      ip,
    );
    const ficha = await fichaDoEquipamento(e.ator, ids[0], HOJE);
    expect(ficha).toMatchObject({ referencia: null, localId: anexo.cozinha });
    const historico = await historicoDoEquipamento(e.ator, ids[0]);
    expect(historico?.eventos[0].dados).toMatchObject({
      de: { edificacao: "Sede" },
      para: { edificacao: "Anexo", caminho: ["Térreo", "Cozinha"] },
    });
  });

  it("retirado não conta prazo, nem na linha", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo, {
      prazos: { recarga: { venceEm: "2026-01-01" } },
    });
    await retirarDeUso(
      e.ator,
      ids[0],
      { versao: 1, motivo: "engano" },
      ip,
      HOJE,
    );
    const r = await lista(e.ator, { situacao: "retirado" });
    expect(r.contagens).toEqual({ vencido: 0, breve: 0, sem_data: 0 });
    expect(r.itens[0].pior).toBeNull();
    expect(r.itens[0].prazos[0]).toMatchObject({
      venceEm: "2026-01-01",
      situacao: null,
      dias: null,
    });
    expect(
      (await lista(e.ator, { situacao: "retirado", prazo: "vencido" })).total,
    ).toBe(0);
  });

  it("vencimento sozinho não passa de 5 anos a contar de hoje", async () => {
    const e = await empresa();
    const com = (venceEm: string) =>
      adicionar(e.ator, e.terreo, {
        prazos: { teste_hidrostatico: { venceEm } },
      });
    expect(await recusa(() => com("2099-01-01"))).toMatch("5 anos");
    expect(await recusa(() => com("2031-12-24"))).toMatch("5 anos");
    await com("2031-12-23");
  });

  it("a edição guarda o antes e o depois, e salvar igual não grava", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo);
    const dados = {
      versao: 1,
      codigo: "EXT-001",
      referencia: "Ao lado da porta",
      atributos: { agente: "po_abc", carga: "4" },
    };
    await editarEquipamento(e.ator, ids[0], dados, ip);
    await editarEquipamento(e.ator, ids[0], { ...dados, versao: 2 }, ip);
    expect(await versaoDe(e.ator, ids[0])).toBe(2);
    const historico = await historicoDoEquipamento(e.ator, ids[0]);
    expect(historico?.eventos).toHaveLength(2);
    expect(historico?.eventos[0].dados).toEqual({
      mudancas: {
        referencia: { mudou: true },
        "dado.carga": { antes: 6, depois: 4 },
      },
    });
  });

  it("o erro em um dos vários diz qual, e a faixa longa tem recado próprio", async () => {
    const e = await empresa();
    expect(
      await recusa(() =>
        adicionar(e.ator, e.terreo, {
          quantidade: 3,
          cada: [{}, {}, { selo: "x".repeat(41) }],
        }),
      ),
    ).toMatch("EXT-003: ");
    expect(
      await recusa(() =>
        adicionar(e.ator, e.terreo, {
          quantidade: 2,
          codigo: `${"A".repeat(29)}9`,
        }),
      ),
    ).toMatch("30 letras");
  });

  it("só editar, em um prédio: cadastra, vê e escolhe local só nele", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    await adicionar(e.ator, anexo.terreo, { codigo: "EXT-900" });
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    const { ids } = await adicionar(zelador, e.cozinha);
    expect((await lista(zelador)).itens).toMatchObject([
      { id: ids[0], podeEditar: true, podeRetirar: false },
    ]);
    expect((await passosDeComeco(zelador)).equipamentos).toBe(true);
    for (const para of ["ver", "editar"] as const) {
      expect(
        (await edificacoesParaEquipamentos(zelador, para)).map((p) => p.id),
      ).toEqual([e.predio]);
    }
    expect(await edificacoesParaEquipamentos(zelador, "excluir")).toEqual([]);
    expect(await arvoreDaEdificacao(zelador, e.predio)).not.toBeNull();
    // Sem brigada.ver, o histórico não diz quem fez.
    const historico = await historicoDoEquipamento(zelador, ids[0]);
    expect(historico?.eventos[0].por).toBeNull();
    const doDono = await historicoDoEquipamento(e.ator, ids[0]);
    expect(doDono?.eventos[0].por).not.toBeNull();
  });

  it("no lote misto, a inspeção vai só para o CO₂", async () => {
    const e = await empresa();
    const po = await adicionar(e.ator, e.terreo);
    const co2 = await adicionar(e.ator, e.terreo, {
      codigo: "EXT-002",
      atributos: { agente: "co2", carga: "6" },
    });
    const ids = [po.ids[0], co2.ids[0]];
    await registrarServico(
      e.ator,
      {
        chave: randomUUID(),
        ids,
        feitoEm: "2026-12-01",
        servicos: [
          { prazo: "recarga", venceEm: "2027-12-01" },
          { prazo: "inspecao_co2", venceEm: "2027-06-01" },
        ],
      },
      ip,
      HOJE,
    );
    const inspecao = async (id: string) =>
      (await fichaDoEquipamento(e.ator, id, HOJE))?.prazos.find(
        (p) => p.tipo === "inspecao_co2",
      )?.venceEm;
    expect(await inspecao(ids[0])).toBeUndefined();
    expect(await inspecao(ids[1])).toBe("2027-06-01");
  });

  it("segunda página da lista e do histórico, filtro por unidade e prédio", async () => {
    const e = await empresa();
    const { id: filial } = await criarUnidade(e.ator, "Filial", ip);
    const longe = await novoPredio(e.ator, filial, "Galpão");
    const { ids } = await adicionar(e.ator, e.terreo, { quantidade: 50 });
    await adicionar(e.ator, longe.terreo, { codigo: "EXT-051" });
    const segunda = await listarEquipamentos(
      e.ator,
      "extintor",
      {},
      { pagina: 1, hoje: HOJE },
    );
    expect(segunda).toMatchObject({ total: 51, temMais: false });
    expect(segunda.itens.map((i) => i.codigo)).toEqual(["EXT-051"]);
    expect((await lista(e.ator, { unidadeId: filial })).total).toBe(1);
    expect((await lista(e.ator, { edificacaoId: e.predio })).total).toBe(50);

    for (let versao = 1; versao <= 20; versao++) {
      await corrigirData(
        e.ator,
        ids[0],
        { prazo: "recarga", venceEm: "2027-01-01", versao },
        ip,
        HOJE,
      );
    }
    const um = await historicoDoEquipamento(e.ator, ids[0]);
    const dois = await historicoDoEquipamento(e.ator, ids[0], { pagina: 1 });
    expect(um).toMatchObject({ temMais: true });
    expect(dois?.eventos.map((v) => v.acao)).toEqual(["cadastrado"]);
  }, 60_000);

  it("as leituras pedidas pela tela respeitam o alcance", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const { ids } = await adicionar(e.ator, e.terreo, { referencia: "Porta" });
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    requisicao.cookie = cookies.get(zelador.usuarioId) ?? "";
    const arvore = await acoes.locaisDaEdificacao(e.predio);
    expect(arvore?.map((l) => l.nome)).toEqual(["Térreo"]);
    expect(await acoes.locaisDaEdificacao(anexo.predio, "ver")).toBeNull();
    expect(await acoes.locaisDaEdificacao(e.predio, "excluir")).toBeNull();
    const achados = await acoes.listarMaisEquipamentos("extintor", {
      busca: "port",
    });
    expect(achados?.itens.map((i) => i.id)).toEqual(ids);
    const nada = await acoes.listarMaisEquipamentos(
      "extintor",
      { busca: "zzz" },
      Number.POSITIVE_INFINITY,
    );
    expect(nada).toMatchObject({ total: 0, itens: [] });
    expect((await acoes.maisHistorico(ids[0], 1e300))?.eventos).toEqual([]);
    expect(await acoes.listarMaisEquipamentos("outro", {})).toBeNull();

    const outra = await empresa();
    requisicao.cookie = outra.cookie;
    expect(await acoes.maisHistorico(ids[0])).toBeNull();
    const vazia = await acoes.listarMaisEquipamentos("extintor", {});
    expect(vazia?.total).toBe(0);
  });

  it("com o local antigo aberto, volta para ele", async () => {
    const e = await empresa();
    const { ids } = await adicionar(e.ator, e.terreo, { referencia: "Porta" });
    await retirarDeUso(
      e.ator,
      ids[0],
      { versao: 1, motivo: "outro", observacao: "CPF 529.982.247-25" },
      ip,
      HOJE,
    );
    const volta = await voltarAoUso(
      e.ator,
      ids[0],
      { versao: 2, localId: e.cozinha },
      ip,
    );
    expect(volta.onde).toBe("Térreo, Sede, Matriz");
    expect(await fichaDoEquipamento(e.ator, ids[0], HOJE)).toMatchObject({
      localId: e.terreo,
      referencia: "Porta",
    });
    // O que foi escrito à mão não ficou no que não se apaga.
    const gravado = await comContexto(e.ator, async (tx) => [
      await tx.select().from(auditoria),
      await tx.select().from(equipamentoEvento),
    ]);
    expect(JSON.stringify(gravado)).not.toContain("529.982");
  });

  it("a chave de um pedido não vale para outro", async () => {
    const e = await empresa();
    const chave = randomUUID();
    const { ids } = await adicionar(e.ator, e.terreo, { chave });
    const itens = [{ id: ids[0], versao: 1 }];
    const recado = "Recarregue a página e tente de novo.";
    expect(
      await recusa(() =>
        moverEquipamentos(e.ator, { chave, itens, localId: e.cozinha }, ip),
      ),
    ).toBe(recado);
    const mover = { chave: randomUUID(), itens, localId: e.cozinha };
    await moverEquipamentos(e.ator, mover, ip);
    // Outra pessoa.
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    expect(await recusa(() => moverEquipamentos(zelador, mover, ip))).toBe(
      recado,
    );
  });

  it("a mesma chave com outros dados não finge que gravou", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const recado = "O primeiro envio já foi gravado";

    const cadastro = extintores(e.terreo);
    await adicionarEquipamentos(e.ator, cadastro, ip, HOJE);
    for (const outro of [
      { observacao: "Outra" },
      { atributos: { agente: "co2", carga: "6" } },
      { codigo: "EXT-050" },
      { localId: e.cozinha },
    ]) {
      expect(
        await recusa(() =>
          adicionarEquipamentos(e.ator, { ...cadastro, ...outro }, ip, HOJE),
        ),
      ).toMatch(recado);
    }
    const [{ id }] = (await lista(e.ator)).itens;

    const servico = {
      chave: randomUUID(),
      ids: [id],
      feitoEm: "2026-12-01",
      servicos: [{ prazo: "recarga", venceEm: "2027-12-01" }],
    };
    await registrarServico(e.ator, servico, ip, HOJE);
    expect(
      await recusa(() =>
        registrarServico(
          e.ator,
          { ...servico, feitoEm: "2026-12-02" },
          ip,
          HOJE,
        ),
      ),
    ).toMatch(recado);

    const mover = {
      chave: randomUUID(),
      itens: [{ id, versao: await versaoDe(e.ator, id) }],
      localId: e.cozinha,
    };
    await moverEquipamentos(e.ator, mover, ip);
    for (const outro of [{ localId: anexo.cozinha }, { referencia: "Nova" }]) {
      expect(
        await recusa(() =>
          moverEquipamentos(e.ator, { ...mover, ...outro }, ip),
        ),
      ).toMatch(recado);
    }
    // Igual continua sendo repetição.
    await adicionarEquipamentos(e.ator, cadastro, ip, HOJE);
    await registrarServico(e.ator, servico, ip, HOJE);
    await moverEquipamentos(e.ator, mover, ip);
    expect((await lista(e.ator)).total).toBe(1);

    // Pela ação, a tela sabe que precisa trocar a chave.
    requisicao.cookie = e.cookie;
    const f = new FormData();
    for (const [k, v] of Object.entries({
      chave: servico.chave,
      id,
      servico: "recarga",
      feitoEm: "2026-12-03",
      "recarga.venceEm": "2027-12-03",
    })) {
      f.set(k, v);
    }
    expect(await acoes.registrarServico({}, f)).toMatchObject({
      jaGravado: true,
    });
  });

  it("a empresa lembrada é a do alcance, e o código não dispara", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const { ids } = await adicionar(e.ator, anexo.terreo);
    await enviarParaManutencao(
      e.ator,
      ids[0],
      { versao: 1, empresa: "Fornecedor do Anexo" },
      ip,
      HOJE,
    );
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    expect(await ultimaEmpresa(zelador)).toBeNull();
    expect(await ultimaEmpresa(e.ator)).toBe("Fornecedor do Anexo");
    await adicionar(e.ator, e.terreo, { codigo: "EXT-999999999999" });
    expect(await proximoCodigo(e.ator, "extintor")).toBe("EXT-002");
    await adicionar(e.ator, e.terreo, { codigo: "EXT-999999" });
    expect(await proximoCodigo(e.ator, "extintor")).toBe("EXT-1000000");
    await adicionar(e.ator, e.terreo, { codigo: "EXT-1000000" });
    expect(await proximoCodigo(e.ator, "extintor")).toBe("EXT-1000001");
  });

  it("com milhares de códigos altos em sequência, a sugestão é rápida", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into equipamento
        (organizacao_id, edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem, atributos, qr)
        select ${org}, ${e.predio}, ${e.terreo}, 'extintor', 'EXT-' || n, 'EXT-' || n, 'EXT-' || n, '{}', ${org} || n
          from generate_series(999999, 1018999) n where n <> 1018000`),
    );
    const antes = performance.now();
    // O primeiro buraco da sequência.
    expect(await proximoCodigo(e.ator, "extintor")).toBe("EXT-1018000");
    expect(
      await recusa(() => adicionar(e.ator, e.terreo, { codigo: "EXT-999999" })),
    ).toBe("O código EXT-999999 já está em uso.");
    // Um por um levava mais de 20 segundos.
    expect(performance.now() - antes).toBeLessThan(5_000);
  }, 60_000);

  it("caractere nulo não vira erro do banco", async () => {
    const e = await empresa();
    await adicionar(e.ator, e.terreo, { referencia: "Porta" });
    expect((await lista(e.ator, { busca: "Por\u0000ta" })).total).toBe(1);
    expect((await lista(e.ator, { busca: "\u0000" })).total).toBe(1);
    await recusa(() => adicionar(e.ator, e.terreo, { observacao: "a\u0000b" }));
  });

  it("o resumo conta quem tem prazo, e os recém-criados vêm por id", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const fumaca = await adicionar(e.ator, e.terreo, {
      tipo: "alarme",
      codigo: "ALA-001",
      atributos: { tipo: "fumaca" },
    });
    const alarme = (await resumoPorTipo(e.ator, {}, HOJE)).find(
      (r) => r.tipo === "alarme",
    );
    expect(alarme).toMatchObject({ emUso: 1, comPrazo: 0 });
    const meu = await adicionar(e.ator, e.terreo);
    const [extintor] = await resumoPorTipo(e.ator, {}, HOJE);
    expect(extintor.comPrazo).toBe(1);

    const longe = await adicionar(e.ator, anexo.terreo, { codigo: "EXT-002" });
    const pedidos = [...longe.ids, ...meu.ids, ...fumaca.ids, "torto"];
    const todos = await equipamentosPorIds(e.ator, "extintor", pedidos, HOJE);
    expect(todos.map((i) => i.codigo)).toEqual(["EXT-001", "EXT-002"]);
    const zelador = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver"],
      e.matriz,
      e.predio,
    );
    const dele = await equipamentosPorIds(zelador, "extintor", pedidos, HOJE);
    expect(dele.map((i) => i.id)).toEqual(meu.ids);
  });

  it("por id vêm até 50, e retirado não vem", async () => {
    const e = await empresa();
    const primeiros = await adicionar(e.ator, e.terreo, { quantidade: 50 });
    const resto = await adicionar(e.ator, e.terreo, { codigo: "EXT-051" });
    const ids = [...primeiros.ids, ...resto.ids];
    const buscar = async (pedidos: string[]) =>
      (await equipamentosPorIds(e.ator, "extintor", pedidos, HOJE)).map(
        (i) => i.id,
      );
    expect(await buscar(ids)).toEqual(primeiros.ids);

    await comContexto(e.ator, (tx) =>
      tx
        .update(equipamento)
        .set({ situacao: "retirado" })
        .where(eq(equipamento.id, ids[0])),
    );
    expect(await buscar(ids.slice(0, 2))).toEqual([ids[1]]);
  });

  it("renomear cargo antigo sem o ver não cobra o que o servidor acrescenta", async () => {
    const e = await empresa();
    const { id } = await criarCargo(
      e.ator,
      {
        nome: "Antigo",
        descricao: "",
        permissoes: ["equipamentos.editar", "rondas.ver"],
      },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`delete from cargo_permissao
        where cargo_id = ${id} and permissao = 'equipamentos.ver'`),
    );
    // Cuida de cargos na empresa inteira e não tem nada de equipamentos.
    const quemCuida = await pessoaNoPredio(
      e.ator,
      ["empresa.cargos"],
      e.matriz,
      e.predio,
    );
    await comContexto(e.ator, (tx) =>
      tx
        .update(atribuicaoCargo)
        .set({ unidadeId: null, edificacaoId: null })
        .where(eq(atribuicaoCargo.membroId, quemCuida.membroId)),
    );
    const ator = await atorDe(quemCuida.usuarioId);
    const [{ versao }] = (await listarCargos(e.ator)).filter(
      (c) => c.id === id,
    );
    await editarCargo(
      ator,
      id,
      {
        nome: "Renomeado",
        descricao: "",
        permissoes: ["equipamentos.editar", "rondas.ver"],
        versao,
      },
      ip,
    );
    const depois = (await listarCargos(e.ator)).find((c) => c.id === id);
    expect(depois?.nome).toBe("Renomeado");
    expect(depois?.permissoes).toContain("equipamentos.ver");
  });

  it("a recusa de arquivar diz quantos, em um campo", async () => {
    const e = await empresa();
    await adicionar(e.ator, e.cozinha, { quantidade: 2 });
    requisicao.cookie = e.cookie;
    const f = new FormData();
    f.set("id", e.terreo);
    expect(await estrutura.arquivarLocal({}, f)).toMatchObject({
      comEquipamento: 2,
      erro: "São 2 em uso. Mova ou retire cada um antes de arquivar.",
    });
  });

  it("cargo com editar ou retirar equipamentos grava o ver junto", async () => {
    const e = await empresa();
    const dados = (permissoes: string[]) => ({
      nome: `Cargo ${randomUUID().slice(0, 8)}`,
      descricao: "",
      permissoes,
    });
    const gravadas = async (id: string) =>
      (
        await comContexto(e.ator, (tx) =>
          tx
            .select()
            .from(cargoPermissao)
            .where(eq(cargoPermissao.cargoId, id)),
        )
      )
        .map((p) => p.permissao)
        .sort();
    const { id } = await criarCargo(
      e.ator,
      dados(["equipamentos.excluir"]),
      ip,
    );
    expect(await gravadas(id)).toEqual([
      "equipamentos.excluir",
      "equipamentos.ver",
    ]);
    const [{ versao }] = (await listarCargos(e.ator)).filter(
      (c) => c.id === id,
    );
    await editarCargo(
      e.ator,
      id,
      { ...dados(["equipamentos.editar"]), versao },
      ip,
    );
    expect(await gravadas(id)).toEqual([
      "equipamentos.editar",
      "equipamentos.ver",
    ]);
  });

  it("arquivar e cadastrar ao mesmo tempo: um dos dois é recusado", async () => {
    const e = await empresa();
    const r = await Promise.allSettled([
      arquivarLocal(e.ator, e.cozinha, true, ip),
      adicionar(e.ator, e.cozinha),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("'foi retirado' só se diz a quem vê o item e pode mexer nele", async () => {
    const e = await empresa();
    const anexo = await novoPredio(e.ator, e.matriz, "Anexo");
    const { ids } = await adicionar(e.ator, anexo.terreo);
    await retirarDeUso(
      e.ator,
      ids[0],
      { versao: 1, motivo: "condenado" },
      ip,
      HOJE,
    );
    const permissoes = ["equipamentos.ver", "equipamentos.editar"];
    // Edita na Sede e não vê o Anexo.
    const naoVe = await pessoaNoPredio(e.ator, permissoes, e.matriz, e.predio);
    // Edita na Sede e, no Anexo, só vê.
    const soVe = await pessoaNoPredio(e.ator, permissoes, e.matriz, e.predio);
    const { id: cargoId } = await criarCargo(
      e.ator,
      {
        nome: "Só vê o Anexo",
        descricao: "",
        permissoes: ["equipamentos.ver"],
      },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId: e.ator.organizacaoId,
        membroId: soVe.membroId,
        cargoId,
        unidadeId: e.matriz,
        edificacaoId: anexo.predio,
      }),
    );
    const soVeAgora = await atorDe(soVe.usuarioId);
    const semEste =
      "Este equipamento não está mais disponível. Recarregue a página.";
    // Com a versão velha (1) e com a de agora (2): a resposta não muda.
    for (const versao of [1, 2]) {
      const tentativas = (ator: Ator) => [
        () => enviarParaManutencao(ator, ids[0], { versao }, ip, HOJE),
        () => voltarDaManutencao(ator, ids[0], { versao }, ip),
        () =>
          corrigirData(
            ator,
            ids[0],
            { prazo: "recarga", venceEm: "2027-01-10", versao },
            ip,
            HOJE,
          ),
        () =>
          editarEquipamento(
            ator,
            ids[0],
            {
              versao,
              codigo: "EXT-001",
              atributos: { agente: "po_abc", carga: "6" },
            },
            ip,
          ),
        () =>
          moverEquipamentos(
            ator,
            {
              chave: randomUUID(),
              itens: [{ id: ids[0], versao }],
              localId: e.terreo,
            },
            ip,
          ),
      ];
      for (const tentativa of tentativas(naoVe)) {
        expect(await recusa(tentativa)).toBe(semEste);
      }
      for (const tentativa of tentativas(soVeAgora)) {
        const frase = await recusa(tentativa);
        expect(frase).not.toMatch(/retirad/);
        expect(frase).not.toBe(semEste);
      }
      // Quem vê e pode ouve que foi retirado.
      for (const tentativa of tentativas(e.ator)) {
        expect(await recusa(tentativa)).toMatch("foi retirado de uso");
      }
    }
  });
});
