import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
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
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import * as atas from "@/modulos/atas/operacoes";
import { ataDeliberacao } from "@/modulos/atas/schema";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { moverEquipamentos } from "@/modulos/equipamentos/operacoes";
import {
  hojeEmBrasilia,
  somarDias,
  somarMeses,
} from "@/modulos/equipamentos/regras";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { criarLocais } from "@/modulos/estrutura/locais";
import { local } from "@/modulos/estrutura/schema";
import { user } from "@/modulos/identidade/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { criarAcessoPorCpf } from "@/modulos/organizacoes/pessoas";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import * as consultaDeRondas from "@/modulos/rondas/consulta";
import { salvarInspecao } from "@/modulos/rondas/inspecao";
import { abrirNaoConformidade } from "@/modulos/rondas/ncs";
import { criarProgramacoes } from "@/modulos/rondas/planejamento";
import { naoConformidade } from "@/modulos/rondas/schema";
import * as treinos from "@/modulos/treinamentos/operacoes";
import {
  exportarRelatorio,
  folhaDoRelatorio,
  podeExportarRelatorio,
} from "./consulta";
import {
  LINHAS_NA_FOLHA,
  RELATORIOS,
  RELATORIOS_NA_FOLHA,
  type Relatorio,
} from "./tipos";

vi.mock("server-only", () => ({}));
vi.mock("@/modulos/armazenamento/armazenamento", async (original) => {
  const real =
    await original<typeof import("@/modulos/armazenamento/armazenamento")>();
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const pasta = mkdtempSync(`${tmpdir()}/fotos-`);
  return { ...real, armazenamento: () => real.emDisco(pasta) };
});

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();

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
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto.ator;
}

/** Matriz com Sede e Anexo, um extintor em cada, inspecionado. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Relatórios",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const predio = async (nome: string, codigo: string) => {
    const { id } = await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome, pavimentos: ["Térreo"] },
      ip,
    );
    const [terreo] = await comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, id)),
    );
    const { ids } = await adicionarEquipamentos(
      ator,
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
    return { id, equipamento: ids[0] };
  };
  const sede = await predio("Sede", "SEDE-1");
  const anexo = await predio("Anexo", "ANEXO-1");
  return { ator, unidadeId: matriz.id, sede, anexo };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com um cargo próprio, num prédio ou na empresa inteira. */
async function pessoa(
  e: Empresa,
  permissoes: string[],
  predio?: string,
  nome?: string,
) {
  const { id: cargoId } = await criarCargo(
    e.ator,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id, nome })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: predio ? e.unidadeId : null,
      edificacaoId: predio ?? null,
    });
  });
  return atorDe(conta.id);
}

const VE_TUDO = [
  "equipamentos.ver",
  "rondas.ver",
  "nao_conformidades.ver",
  "brigada.ver",
];
const GERA = [...VE_TUDO, "relatorios.gerar"];
const TIRA = [...GERA, "relatorios.exportar"];

/** Ver e gerar num prédio; "exportar" na empresa inteira. */
async function doPredio(e: Empresa, predio: string) {
  const ali = await pessoa(e, GERA, predio);
  const exporta = await pessoa(e, ["relatorios.exportar"]);
  return { ...ali, concessoes: [...ali.concessoes, ...exporta.concessoes] };
}

/** As linhas do CSV, sem o cabeçalho, cada uma como texto. */
async function linhas(
  ator: Ator,
  qual: Relatorio,
  filtros = {},
): Promise<string[]> {
  const r = await exportarRelatorio(ator, qual, filtros, ip);
  return r.conteudo.trimEnd().split("\r\n").slice(1);
}

/** As células de uma linha do CSV, sem as aspas. */
const celulasDoCsv = (linha: string) =>
  [...linha.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
    m[1].replaceAll('""', '"'),
  );

/**
 * A folha de impressão tem as linhas do CSV, só com as colunas do papel. No
 * CSV a célula perigosa leva apóstrofo; no papel sai como é, sem o que não se
 * vê. Gasta dois do limite por hora de quem pede.
 */
async function confereAFolha(quem: Ator, qual: Relatorio, filtros = {}) {
  const csv = (await exportarRelatorio(quem, qual, filtros, ip)).conteudo
    .trimEnd()
    .split("\r\n")
    .map(celulasDoCsv);
  const folha = await folhaDoRelatorio(quem, qual, filtros, ip);
  const indices = folha.colunas.map((c) => csv[0].indexOf(c));
  expect(indices.every((i) => i >= 0)).toBe(true);
  expect(folha.colunasNoCsv).toBe(csv[0].length);
  const noPapel = (c: string) =>
    c.replace(/^'/, "").replace(/[\u200B\u200E\u200F\u202E]/g, " ");
  expect(folha.linhas).toEqual(
    csv.slice(1).map((l) => indices.map((i) => noPapel(l[i]))),
  );
  expect(folha.total).toBe(folha.linhas.length);
  expect(folha.cortado).toBe(false);
  return folha;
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

const planejar = (e: Empresa) =>
  criarProgramacoes(
    e.ator,
    {
      tipos: ["extintor"],
      unidadeId: e.unidadeId,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );

async function inspecionar(e: Empresa, equipamentos: string[]) {
  const [ronda] = (await consultaDeRondas.listarRondas(e.ator)).rondas;
  for (const equipamento of equipamentos) {
    const tela = await consultaDeRondas.telaDeInspecao(
      e.ator,
      ronda.id,
      equipamento,
    );
    if (!tela) throw new Error("sem tela");
    await salvarInspecao(
      e.ator,
      {
        id: randomUUID(),
        rondaId: ronda.id,
        equipamentoId: equipamento,
        checklistVersao: tela.checklistVersao,
        comecouEm: new Date().toISOString(),
        aberta: "lista",
        observacao: "@observação",
        respostas: tela.itens.map((i) => ({
          itemId: i.id,
          resposta: "conforme" as const,
        })),
      },
      ip,
    );
  }
}

/**
 * Segura um pedido logo depois de contar os arquivos da última hora, que é o
 * único ponto entre a primeira conferência do limite e a trava. Desligado, não
 * muda nada.
 */
const depoisDeContar = vi.hoisted(() => ({
  segurar: null as null | ((contados: number) => Promise<void>),
}));

vi.mock("@/db/cliente", async (original) => {
  const real = await original<typeof import("@/db/cliente")>();
  const comContagemSegura: typeof real.comContexto = (contexto, fn) =>
    real.comContexto(contexto, (tx) => {
      const contar = tx.$count.bind(tx);
      tx.$count = ((...args: Parameters<typeof contar>) => {
        const { segurar } = depoisDeContar;
        if (!segurar) return contar(...args);
        return contar(...args).then(async (n) => {
          await segurar(n);
          return n;
        });
      }) as typeof tx.$count;
      return fn(tx);
    });
  return { ...real, comContexto: comContagemSegura };
});

/**
 * Os que a empresa base tem o que mostrar. Turmas e certificados têm a empresa
 * e os testes de alcance deles mais abaixo.
 */
// Os da regularização têm os testes deles em regularizacao.banco.test.ts, e
// esta empresa não tem documento nem processo.
const DOS_SETE = RELATORIOS.filter(
  (q) => !["documentos", "processos", "exigencias", "predios"].includes(q),
);
const DA_BASE = RELATORIOS.filter(
  (q) =>
    ![
      "turmas",
      "certificados",
      "documentos",
      "processos",
      "exigencias",
      "predios",
    ].includes(q),
);

let a: Empresa;
const cpf = cpfAleatorio();

beforeAll(async () => {
  a = await empresa();
  await planejar(a);
  await inspecionar(a, [a.sede.equipamento, a.anexo.equipamento]);
  const { membroId } = await criarAcessoPorCpf(
    a.ator,
    {
      nome: '=HYPERLINK("x";"y")',
      cpf,
      cargoId: (await listarCargos(a.ator)).find((c) => c.nome === "Brigadista")
        ?.id,
    },
    ip,
  );
  expect(membroId).toBeTruthy();
  // Uma ata publicada em cada prédio, para o relatório de atas.
  for (const predio of [a.sede, a.anexo]) {
    const { id } = await atas.criarAta(
      a.ator,
      {
        chave: randomUUID(),
        data: hoje,
        titulo: predio === a.sede ? "Reunião do mês" : "Reunião do Anexo",
        texto: "Presentes todos.",
        unidadeId: a.unidadeId,
        edificacaoId: predio.id,
        participantes: [a.ator.membroId],
        deliberacoes: [],
      },
      ip,
    );
    await atas.publicarAta(a.ator, { id, versao: 1 }, ip);
  }
}, 60_000);

describe("relatórios", () => {
  it("cada um sai com o cabeçalho, as datas e a marca do Excel", async () => {
    const r = await exportarRelatorio(a.ator, "equipamentos", {}, ip);
    expect(r.conteudo.startsWith('\uFEFF"Código";"Tipo"')).toBe(true);
    expect(r.arquivo).toBe(`equipamentos-${hoje}.csv`);
    expect([r.linhas, r.total, r.aviso]).toEqual([2, 2, undefined]);
    const feitas = await linhas(a.ator, "inspecoes");
    expect(feitas).toHaveLength(2);
    expect(feitas[0]).toContain(`"${hoje.split("-").reverse().join("/")}"`);
    expect(feitas[0]).toContain('"Matriz"');
    // O que parece fórmula sai como texto.
    expect(feitas[0]).toContain(`"'@observação"`);
    const gente = (await linhas(a.ator, "pessoas")).join("\n");
    expect(gente).toContain(`"'=HYPERLINK(""x"";""y"")"`);
  });

  it("o CPF não sai, nem mascarado", async () => {
    const digitos = cpf.replace(/\D/g, "");
    const pontuado = digitos.replace(
      /(\d{3})(\d{3})(\d{3})(\d{2})/,
      "$1.$2.$3-$4",
    );
    for (const qual of DOS_SETE) {
      const { conteudo } = await exportarRelatorio(a.ator, qual, {}, ip);
      expect(conteudo).not.toContain(digitos);
      expect(conteudo).not.toContain(pontuado);
      expect(conteudo).not.toMatch(/\*\*\*|CPF|\d{3}\.\d{3}/i);
    }
  });

  it("quem tira de um prédio leva só o prédio, e sem e-mail", async () => {
    await criarAbertas();
    await pessoa(a, VE_TUDO, a.anexo.id, "Só do Anexo");
    await pessoa(a, VE_TUDO, a.sede.id, "Só da Sede");
    const daSede = await doPredio(a, a.sede.id);
    for (const qual of DA_BASE) {
      const saiu = await linhas(daSede, qual);
      expect(saiu.length, qual).toBeGreaterThan(0);
      expect(saiu.join("\n"), qual).not.toContain("Anexo");
      expect(saiu.join("\n"), qual).not.toContain("@exemplo.test");
    }
    const gente = (await linhas(daSede, "pessoas")).join("\n");
    expect(gente).toContain("Só da Sede");
    expect(gente).not.toContain("Só do Anexo");
    // A empresa inteira leva os dois.
    const todos = (await linhas(a.ator, "pessoas")).join("\n");
    expect(todos).toContain("Só do Anexo");
    // Pedir o outro prédio pelo filtro não abre.
    for (const qual of DA_BASE) {
      expect(
        await linhas(daSede, qual, { edificacaoId: a.anexo.id }),
        qual,
      ).toEqual([]);
    }
  });

  it("o e-mail só vai para quem já o vê em Pessoas", async () => {
    // Como o Auditor: vê a brigada e tira relatório, sem ver contatos.
    const semContato = await pessoa(a, TIRA);
    const sem = (await linhas(semContato, "pessoas")).join("\n");
    expect(sem).toContain("Brigadista");
    expect(sem).not.toContain("@exemplo.test");
    const doMaster = (await linhas(a.ator, "pessoas")).join("\n");
    expect(doMaster).toContain("@exemplo.test");
  });

  it("o corte por lugar vale em Pessoas mesmo para quem vê a brigada toda", async () => {
    await pessoa(a, VE_TUDO, a.anexo.id, "Fica no Anexo");
    await pessoa(a, VE_TUDO, a.sede.id, "Fica na Sede");
    const ve = await pessoa(a, [...VE_TUDO, "relatorios.exportar"]);
    const gera = await pessoa(a, ["relatorios.gerar"], a.sede.id);
    const junto = {
      ...ve,
      concessoes: [...ve.concessoes, ...gera.concessoes],
    };
    const gente = (await linhas(junto, "pessoas")).join("\n");
    expect(gente).toContain("Fica na Sede");
    expect(gente).not.toContain("Fica no Anexo");
    expect(gente).not.toContain("Empresa inteira");
  });

  it("o nome de quem fez e do responsável só onde a pessoa vê a brigada", async () => {
    const e = await empresa();
    await planejar(e);
    await inspecionar(e, [e.sede.equipamento, e.anexo.equipamento]);
    await abrirEm(e, [e.sede.equipamento, e.anexo.equipamento]);
    await comContexto(e.ator, async (tx) => {
      await tx
        .update(membro)
        .set({ nome: "Fulana Que Fez" })
        .where(eq(membro.id, e.ator.membroId));
      await tx.update(naoConformidade).set({ responsavelId: e.ator.membroId });
    });
    const semBrigada = [
      "rondas.ver",
      "nao_conformidades.ver",
      "relatorios.gerar",
      "relatorios.exportar",
    ];
    const semNomes = await pessoa(e, semBrigada);
    const naSede = await pessoa(e, ["brigada.ver"], e.sede.id);
    const soNaSede = {
      ...semNomes,
      concessoes: [...semNomes.concessoes, ...naSede.concessoes],
    };
    for (const qual of ["inspecoes", "nao-conformidades"] as const) {
      const sem = await linhas(semNomes, qual);
      expect(sem, qual).toHaveLength(2);
      expect(sem.join("\n"), qual).not.toContain("Fulana");
      const comNome = (await linhas(soNaSede, qual)).filter((l) =>
        l.includes("Fulana Que Fez"),
      );
      expect(comNome, qual).toHaveLength(1);
      expect(comNome[0], qual).toContain('"Sede"');
    }
    // Sem filtrar, vêm todas as situações, pelo número.
    await comContexto(e.ator, (tx) =>
      tx
        .update(naoConformidade)
        .set({ situacao: "concluida", concluidaEm: new Date() })
        .where(eq(naoConformidade.numero, 1)),
    );
    expect(
      (await linhas(e.ator, "nao-conformidades")).map((l) => l.split(";")[0]),
    ).toEqual(['"1"', '"2"']);
  });

  it("vinte arquivos por hora, e quem passou não pega a trava", async () => {
    const e = await empresa();
    const feitos = (quantos: number) =>
      comContexto(e.ator, async (tx) => {
        for (let i = 0; i < quantos; i++) {
          await registrarAuditoria(tx, {
            organizacaoId: e.ator.organizacaoId,
            atorUsuarioId: e.ator.usuarioId,
            acao: "relatorio.exportado",
            alvoTipo: "relatorio",
            ip,
          });
        }
      });
    await feitos(19);
    expect(await linhas(e.ator, "equipamentos")).toHaveLength(2);
    const cheio =
      "Você já exportou muitas vezes. Tente de novo daqui a uma hora.";
    const pedir = () =>
      recusa(() => exportarRelatorio(e.ator, "equipamentos", {}, ip));
    expect(await pedir()).toBe(cheio);
    // Com a trava na mão de outro, a resposta é a do limite: nem chegou nela.
    const outro = new Client({ connectionString: urlDoDono() });
    await outro.connect();
    onTestFinished(() => outro.end());
    await outro.query("begin");
    await outro.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `exportar:${e.ator.organizacaoId}`,
    ]);
    expect(await pedir()).toBe(cheio);
    expect(
      await recusa(() => exportarRelatorio(a.ator, "equipamentos", {}, ip)),
    ).toBe("ok");
  });

  it("quem contou antes do vigésimo confere de novo com a trava", async () => {
    const e = await empresa();
    await comContexto(e.ator, async (tx) => {
      for (let i = 0; i < 19; i++) {
        await registrarAuditoria(tx, {
          organizacaoId: e.ator.organizacaoId,
          atorUsuarioId: e.ator.usuarioId,
          acao: "relatorio.exportado",
          alvoTipo: "relatorio",
          ip,
        });
      }
    });
    const pedir = () =>
      recusa(() => exportarRelatorio(e.ator, "equipamentos", {}, ip));

    // Três contam 19 e param antes da trava.
    const contados: number[] = [];
    let soltar = () => {};
    const porta = new Promise<void>((ok) => {
      soltar = ok;
    });
    let pararam = () => {};
    const osTres = new Promise<void>((ok) => {
      pararam = ok;
    });
    onTestFinished(() => {
      depoisDeContar.segurar = null;
      soltar();
    });
    depoisDeContar.segurar = async (n) => {
      // Só a primeira contagem de cada um dos três espera.
      if (contados.length >= 3) return;
      contados.push(n);
      if (contados.length === 3) pararam();
      await porta;
    };
    const atrasados = [pedir(), pedir(), pedir()];
    await osTres;
    expect(contados).toEqual([19, 19, 19]);

    // O vigésimo passa na frente e sai; só então os três tentam a trava.
    expect(await pedir()).toBe("ok");
    soltar();
    expect(await Promise.all(atrasados)).not.toContain("ok");
    const registros = await comContexto(e.ator, (tx) =>
      tx.$count(auditoria, eq(auditoria.acao, "relatorio.exportado")),
    );
    expect(registros).toBe(20);
  });

  it("sem uma das permissões, não sai", async () => {
    for (const permissoes of [
      VE_TUDO,
      [...VE_TUDO, "relatorios.exportar"],
      [...VE_TUDO, "relatorios.gerar"],
      ["relatorios.gerar", "relatorios.exportar"],
    ]) {
      const ator = await pessoa(a, permissoes);
      for (const qual of RELATORIOS) {
        expect(await recusa(() => exportarRelatorio(ator, qual, {}, ip))).toBe(
          SEM_PERMISSAO,
        );
      }
    }
    // "Exportar" num prédio não vale, nem com o resto na empresa inteira.
    const ve = await pessoa(a, GERA);
    const ali = await pessoa(a, ["relatorios.exportar"], a.sede.id);
    const junto = { ...ve, concessoes: [...ve.concessoes, ...ali.concessoes] };
    expect(
      await recusa(() => exportarRelatorio(junto, "equipamentos", {}, ip)),
    ).toBe(SEM_PERMISSAO);
  });

  it("outra empresa não traz nada daqui", async () => {
    const b = await empresa();
    for (const qual of DA_BASE) {
      const tudo = (await linhas(b.ator, qual)).join("\n");
      expect(tudo).not.toContain("HYPERLINK");
      for (const filtros of [
        { unidadeId: a.unidadeId },
        { edificacaoId: a.sede.id },
      ]) {
        expect(await linhas(b.ator, qual, filtros), qual).toEqual([]);
      }
    }
  });

  it("período e teto com aviso", async () => {
    const amanha = somarDias(hoje, 1);
    expect(await linhas(a.ator, "inspecoes", { de: amanha })).toEqual([]);
    expect(
      await linhas(a.ator, "inspecoes", { de: hoje, ate: hoje }),
    ).toHaveLength(2);
    const cortado = await exportarRelatorio(a.ator, "equipamentos", {}, ip, {
      teto: 1,
    });
    expect([cortado.linhas, cortado.total]).toEqual([1, 2]);
    expect(cortado.aviso).toMatch(
      "primeiras 1 linhas de 2; ficaram de fora 1.",
    );
  });

  it("filtro que não se reconhece é recusado no campo dele", async () => {
    const amanha = somarDias(hoje, 1);
    const casos: [Relatorio, unknown, string][] = [
      ["equipamentos", { edificacaoId: "sede" }, "edificacaoId"],
      ["pessoas", { unidadeId: `${a.unidadeId}x` }, "unidadeId"],
      ["equipamentos", { tipo: "extintores" }, "tipo"],
      ["equipamentos", { situacao: "aberta" }, "situacao"],
      ["nao-conformidades", { situacao: "em_uso" }, "situacao"],
      ["inspecoes", { de: "ontem" }, "de"],
      ["inspecoes", { ate: "31/12/2026" }, "ate"],
      ["inspecoes", { ate: `${hoje}T00:00:00Z` }, "ate"],
      ["inspecoes", { de: 20261224 }, "de"],
      ["inspecoes", { de: amanha, ate: hoje }, "ate"],
      ["pessoas", { tipo: "extintor" }, "tipo"],
      ["equipamentos", { de: hoje }, "de"],
      ["inspecoes", { situacao: "aberta" }, "situacao"],
      ["equipamentos", { predio: a.sede.id }, "filtros"],
      ["equipamentos", { tipo: ["extintor"] }, "tipo"],
      ["equipamentos", "tudo", "filtros"],
    ];
    for (const [qual, filtros, campo] of casos) {
      const erro = await exportarRelatorio(
        a.ator,
        qual,
        filtros as object,
        ip,
      ).then(
        () => undefined,
        (e: { campo?: string }) => e,
      );
      expect(erro?.campo, JSON.stringify([qual, filtros])).toBe(campo);
    }
    // Vazio é não filtrar.
    expect(
      await linhas(a.ator, "equipamentos", { tipo: "", situacao: undefined }),
    ).toHaveLength(2);
    expect(
      await linhas(a.ator, "equipamentos", {
        edificacaoId: a.sede.id.toUpperCase(),
      }),
    ).toHaveLength(1);
  });

  it("a inspeção sai no andar em que foi feita, e o equipamento no de hoje", async () => {
    const e = await empresa();
    await planejar(e);
    await inspecionar(e, [e.sede.equipamento]);
    await criarLocais(
      e.ator,
      {
        edificacaoId: e.sede.id,
        paiId: null,
        tipo: "pavimento",
        nomes: ["3º andar"],
      },
      ip,
    );
    const [terceiro] = await comContexto(e.ator, (tx) =>
      tx.select().from(local).where(eq(local.nome, "3º andar")),
    );
    await moverEquipamentos(
      e.ator,
      {
        chave: randomUUID(),
        itens: [{ id: e.sede.equipamento, versao: 1 }],
        localId: terceiro.id,
      },
      ip,
    );
    const [feita] = await linhas(e.ator, "inspecoes");
    expect(feita).toContain('"Sede";"Térreo"');
    expect(feita).not.toContain("3º andar");
    const hojeFica = await linhas(e.ator, "equipamentos", {
      edificacaoId: e.sede.id,
    });
    expect(hojeFica[0]).toContain('"Sede";"3º andar"');
  });

  it("na ordem de cada um, com as palavras da tela", async () => {
    const e = await empresa();
    const codigos = async (ator: Ator) =>
      (await linhas(ator, "equipamentos")).map((l) => l.split(";")[0]);
    // Anexo antes de Sede, pelo nome, ainda que criado depois.
    expect(await codigos(e.ator)).toEqual(['"ANEXO-1"', '"SEDE-1"']);
    expect((await linhas(e.ator, "equipamentos"))[0]).toContain('"Extintor"');
    await pessoa(e, VE_TUDO, undefined, "Zulmira");
    await pessoa(e, VE_TUDO, undefined, "Ana");
    const gente = await linhas(e.ator, "pessoas");
    expect(gente[0]).toMatch(/^"Ana";.*;"Ativa";|^"Ana";"";"Ativa";/);
    expect(gente.at(-1)).toMatch(/^"Zulmira"/);
    // Inspeções: a mais nova primeiro, e o teto deixa de fora a mais antiga.
    await planejar(e);
    await inspecionar(e, [e.sede.equipamento]);
    await inspecionar(e, [e.anexo.equipamento]);
    const feitas = await linhas(e.ator, "inspecoes");
    expect([feitas[0], feitas[1]].map((l) => l.includes('"Anexo"'))).toEqual([
      true,
      false,
    ]);
    const cortado = await exportarRelatorio(e.ator, "inspecoes", {}, ip, {
      teto: 1,
    });
    expect(cortado.conteudo).toContain('"ANEXO-1"');
    expect(cortado.conteudo).not.toContain('"SEDE-1"');
  });

  it("grava a auditoria com os filtros e as contagens, sem conteúdo", async () => {
    const b = await empresa();
    await exportarRelatorio(
      b.ator,
      "equipamentos",
      { edificacaoId: b.sede.id, situacao: "em_uso", tipo: "" },
      ip,
    );
    const [registro] = await comContexto(b.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "relatorio.exportado")),
    );
    expect(registro.dados).toEqual({
      relatorio: "equipamentos",
      situacao: "em_uso",
      edificacaoId: b.sede.id,
      linhas: 1,
      total: 1,
    });
    const { itens } = await listarAuditoria(b.ator, {});
    expect(
      itens.find((i) => i.acao === "relatorio.exportado")?.campos,
    ).toMatchObject({ alvo: "equipamentos", registros: 1 });
    // Recusado não grava.
    const semNada = await pessoa(b, VE_TUDO);
    await recusa(() => exportarRelatorio(semNada, "pessoas", {}, ip));
    expect(
      await comContexto(b.ator, (tx) =>
        tx.$count(auditoria, eq(auditoria.acao, "relatorio.exportado")),
      ),
    ).toBe(1);
  });
});

const criarAbertas = () =>
  abrirEm(a, [a.sede.equipamento, a.anexo.equipamento]);

/** Uma não-conformidade em cada um. */
async function abrirEm(e: Empresa, equipamentos: string[]) {
  const { enviarFoto } = await import("@/modulos/rondas/fotos");
  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 10, 0, 10, 1, 1, 0x11, 0, 0xff, 0xda,
    0, 2, 0x12, 0xff, 0xd9,
  ]);
  for (const equipamento of equipamentos) {
    const foto = await enviarFoto(e.ator, {
      equipamentoId: equipamento,
      dados: jpeg,
      daGaleria: false,
    });
    await abrirNaoConformidade(
      e.ator,
      {
        equipamentoId: equipamento,
        titulo: "-lacre rompido",
        gravidade: "alta",
        fotoIds: [foto.id],
      },
      ip,
    );
  }
}

describe("relatório de atas", () => {
  const TEXTO = "TEXTO-QUE-NAO-SAI";
  const ontem = somarDias(hoje, -1);
  const antiga = somarDias(hoje, -40);
  const dia = (d: string) => d.split("-").reverse().join("/");
  let c: Empresa;
  let colega: Ator;
  let daSede = "";

  /** Uma ata publicada, com a dona e o colega na lista. */
  async function ata(muda: Partial<atas.DadosDaAta> = {}) {
    const { id } = await atas.criarAta(
      c.ator,
      {
        chave: randomUUID(),
        data: ontem,
        titulo: "Reunião",
        texto: TEXTO,
        participantes: [c.ator.membroId, colega.membroId],
        deliberacoes: [],
        ...muda,
      },
      ip,
    );
    await atas.publicarAta(c.ator, { id, versao: 1 }, ip);
    return id;
  }

  beforeAll(async () => {
    c = await empresa();
    colega = await pessoa(c, ["brigada.ver"], undefined, "Colega");
    // 1: da empresa inteira, antiga, com duas deliberações, uma concluída, e
    // uma assinatura.
    const geral = await ata({
      data: antiga,
      titulo: "=Geral",
      deliberacoes: [
        {
          texto: "Trocar a placa",
          responsavelId: colega.membroId,
          prazo: hoje,
        },
        {
          texto: "Comprar lanterna",
          responsavelId: colega.membroId,
          prazo: hoje,
        },
      ],
    });
    await atas.assinarAta(colega, { id: geral, versaoDoTexto: 1 }, ip);
    const [primeira] = await comContexto(c.ator, (tx) =>
      tx
        .select({ id: ataDeliberacao.id })
        .from(ataDeliberacao)
        .where(eq(ataDeliberacao.ataId, geral))
        .orderBy(ataDeliberacao.ordem),
    );
    await atas.concluirDeliberacao(
      c.ator,
      { id: primeira.id, concluida: true },
      ip,
    );
    // 2: da Sede, assinada pelos dois e depois retificada.
    daSede = await ata({
      titulo: "Da Sede",
      unidadeId: c.unidadeId,
      edificacaoId: c.sede.id,
    });
    await atas.assinarAta(c.ator, { id: daSede, versaoDoTexto: 1 }, ip);
    await atas.assinarAta(colega, { id: daSede, versaoDoTexto: 1 }, ip);
    await atas.retificarAta(
      c.ator,
      { id: daSede, versao: 2, titulo: "Da Sede", texto: `${TEXTO} de novo` },
      ip,
    );
    await atas.assinarAta(colega, { id: daSede, versaoDoTexto: 2 }, ip);
    // 3: do Anexo, cancelada.
    const doAnexo = await ata({
      titulo: "Do Anexo",
      unidadeId: c.unidadeId,
      edificacaoId: c.anexo.id,
    });
    await atas.cancelarAta(c.ator, { id: doAnexo }, ip);
    // Um rascunho, que não sai.
    await atas.criarAta(
      c.ator,
      {
        chave: randomUUID(),
        data: ontem,
        titulo: "Rascunho",
        texto: TEXTO,
        participantes: [c.ator.membroId],
        deliberacoes: [],
      },
      ip,
    );
  }, 60_000);

  it("uma linha por ata, só com contagens, sem o texto e sem rascunho", async () => {
    const r = await exportarRelatorio(c.ator, "atas", {}, ip);
    const [cabecalho, ...saidas] = r.conteudo.trimEnd().split("\r\n");
    expect(cabecalho).toBe(
      '\uFEFF"Número";"Data da reunião";"Título";"Lugar";"Situação";"Versão do texto";"Participantes";"Assinaram";"Faltam";"Deliberações abertas";"Deliberações concluídas"',
    );
    // A mais nova primeiro. Na retificada só conta quem assinou o texto de
    // agora; na cancelada não falta ninguém.
    expect(saidas).toEqual([
      `"3";"${dia(ontem)}";"Do Anexo";"Matriz > Anexo";"Cancelada";"1";"2";"0";"";"0";"0"`,
      `"2";"${dia(ontem)}";"Da Sede";"Matriz > Sede";"Publicada";"2";"2";"1";"1";"0";"0"`,
      `"1";"${dia(antiga)}";"'=Geral";"Empresa inteira";"Publicada";"1";"2";"1";"1";"1";"1"`,
    ]);
    expect(r.conteudo).not.toContain(TEXTO);
    expect(r.conteudo).not.toContain("Colega");
    expect(r.conteudo).not.toContain("Trocar a placa");
    expect(r.arquivo).toBe(`atas-${hoje}.csv`);
  });

  it("filtra por dia da reunião, situação e lugar, e recusa o que não usa", async () => {
    const numeros = async (filtros: object) =>
      (await linhas(c.ator, "atas", filtros)).map((l) => l.split(";")[0]);
    expect(await numeros({ ate: antiga })).toEqual(['"1"']);
    expect(await numeros({ de: ontem, ate: ontem })).toEqual(['"3"', '"2"']);
    expect(await numeros({ de: hoje })).toEqual([]);
    expect(await numeros({ situacao: "cancelada" })).toEqual(['"3"']);
    expect(await numeros({ situacao: "publicada" })).toEqual(['"2"', '"1"']);
    expect(await numeros({ edificacaoId: c.sede.id })).toEqual(['"2"']);
    // Pela unidade, a da empresa inteira não vem.
    expect(await numeros({ unidadeId: c.unidadeId })).toEqual(['"3"', '"2"']);
    for (const [filtros, campo] of [
      [{ tipo: "extintor" }, "tipo"],
      [{ situacao: "rascunho" }, "situacao"],
      [{ situacao: "em_uso" }, "situacao"],
      [{ de: hoje, ate: ontem }, "ate"],
    ] as const) {
      await expect(
        exportarRelatorio(c.ator, "atas", filtros, ip),
      ).rejects.toMatchObject({ campo });
    }
  });

  it("teto com aviso: ficam as de número maior", async () => {
    const r = await exportarRelatorio(c.ator, "atas", {}, ip, { teto: 2 });
    expect([r.linhas, r.total]).toEqual([2, 3]);
    expect(r.aviso).toMatch("primeiras 2 linhas de 3; ficaram de fora 1.");
    expect(r.conteudo).not.toContain("Geral");
  });

  it("cada pessoa leva só as atas do lugar em que vê e gera relatório", async () => {
    const titulos = async (ator: Ator) =>
      (await linhas(ator, "atas")).map((l) => l.split(";")[2]);
    expect(await titulos(await doPredio(c, c.sede.id))).toEqual(['"Da Sede"']);
    // Cuidar das atas serve no lugar de ver a brigada.
    const cuida = await pessoa(c, [
      "brigada.atas",
      "relatorios.gerar",
      "relatorios.exportar",
    ]);
    expect(await titulos(cuida)).toHaveLength(3);
    // Vê a brigada toda, mas gera relatório só no Anexo.
    const ve = await pessoa(c, ["brigada.ver", "relatorios.exportar"]);
    const gera = await pessoa(c, ["relatorios.gerar"], c.anexo.id);
    expect(
      await titulos({
        ...ve,
        concessoes: [...ve.concessoes, ...gera.concessoes],
      }),
    ).toEqual(['"Do Anexo"']);
    // Participar da ata, sem ver a brigada, não a põe no arquivo.
    const participa = await pessoa(c, [
      "equipamentos.ver",
      "relatorios.gerar",
      "relatorios.exportar",
    ]);
    await atas.mudarParticipantes(
      c.ator,
      { id: daSede, entram: [participa.membroId], saem: [] },
      ip,
    );
    expect(
      await recusa(() => exportarRelatorio(participa, "atas", {}, ip)),
    ).toBe(SEM_PERMISSAO);
    expect(podeExportarRelatorio(participa, "atas")).toBe(false);
    expect(podeExportarRelatorio(cuida, "atas")).toBe(true);
    // Ver só na Sede e gerar só no Anexo: nenhuma ata tem os dois.
    const veSede = await pessoa(c, ["brigada.ver"], c.sede.id);
    const exporta = await pessoa(c, ["relatorios.exportar"]);
    expect(
      await titulos({
        ...veSede,
        concessoes: [
          ...veSede.concessoes,
          ...exporta.concessoes,
          ...gera.concessoes,
        ],
      }),
    ).toEqual([]);
  });

  it("outra empresa não leva ata daqui, nem pelo filtro de lugar", async () => {
    const b = await empresa();
    expect(await linhas(b.ator, "atas")).toEqual([]);
    expect(await linhas(b.ator, "atas", { edificacaoId: c.sede.id })).toEqual(
      [],
    );
    expect(await linhas(b.ator, "atas", { unidadeId: c.unidadeId })).toEqual(
      [],
    );
  });

  it("grava a auditoria com os filtros e as contagens, sem título", async () => {
    const b = await empresa();
    await exportarRelatorio(b.ator, "atas", { situacao: "publicada" }, ip);
    const [registro] = await comContexto(b.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "relatorio.exportado")),
    );
    expect(registro.dados).toEqual({
      relatorio: "atas",
      situacao: "publicada",
      linhas: 0,
      total: 0,
    });
    const { itens } = await listarAuditoria(b.ator, {});
    expect(
      itens.find((i) => i.acao === "relatorio.exportado")?.campos,
    ).toMatchObject({ alvo: "atas", registros: 0 });
  });
});

describe("folha de impressão das atas", () => {
  it("as linhas do CSV com as colunas do papel, sem o texto, e o lugar só para quem alcança", async () => {
    const d = await empresa();
    for (const predio of [d.sede, d.anexo]) {
      const { id } = await atas.criarAta(
        d.ator,
        {
          chave: randomUUID(),
          data: somarDias(hoje, -1),
          titulo: predio === d.sede ? "Da Sede" : "Do Anexo",
          texto: "TEXTO-QUE-NAO-SAI",
          unidadeId: d.unidadeId,
          edificacaoId: predio.id,
          participantes: [d.ator.membroId],
          deliberacoes: [],
        },
        ip,
      );
      await atas.publicarAta(d.ator, { id, versao: 1 }, ip);
    }
    const tudo = await pessoa(d, TIRA);
    const daSede = await doPredio(d, d.sede.id);
    const titulos = [];
    for (const quem of [tudo, daSede]) {
      const folha = await confereAFolha(quem, "atas");
      expect(folha.colunas).toEqual([
        "Número",
        "Data da reunião",
        "Título",
        "Lugar",
        "Situação",
        "Participantes",
        "Assinaram",
        "Faltam",
        "Deliberações abertas",
      ]);
      expect(folha.colunasNoCsv).toBe(11);
      expect(JSON.stringify(folha)).not.toContain("TEXTO-QUE-NAO-SAI");
      titulos.push(folha.linhas.map((l) => l[2]).sort());
    }
    expect(titulos).toEqual([["Da Sede", "Do Anexo"], ["Da Sede"]]);
    const dia = (x: string) => x.split("-").reverse().join("/");
    const comFiltro = await folhaDoRelatorio(
      tudo,
      "atas",
      {
        de: somarDias(hoje, -2),
        ate: hoje,
        situacao: "publicada",
        edificacaoId: d.anexo.id,
      },
      ip,
    );
    expect(comFiltro.cabecalho).toMatchObject({
      relatorio: "atas",
      lugar: "Matriz > Anexo",
      filtros: [
        {
          rotulo: "Período (dia da reunião)",
          valor: `de ${dia(somarDias(hoje, -2))} a ${dia(hoje)}`,
        },
        { rotulo: "Situação", valor: "Publicada" },
      ],
    });
    expect(comFiltro.linhas.map((l) => l[2])).toEqual(["Do Anexo"]);
    // Quem cuida das atas só na Sede (sem ver a brigada) alcança a Sede.
    const cuida = {
      ...(await pessoa(d, ["brigada.atas", "relatorios.gerar"], d.sede.id)),
    };
    const exporta = await pessoa(d, ["relatorios.exportar"]);
    cuida.concessoes = [...cuida.concessoes, ...exporta.concessoes];
    const lugar = async (quem: Ator, predio: string) => {
      const folha = await folhaDoRelatorio(
        quem,
        "atas",
        { edificacaoId: predio },
        ip,
      );
      return [folha.cabecalho.lugar, folha.linhas.length];
    };
    expect(await lugar(cuida, d.sede.id)).toEqual(["Matriz > Sede", 1]);
    for (const quem of [cuida, daSede]) {
      expect(await lugar(quem, d.anexo.id)).toEqual([
        "Lugar não encontrado",
        0,
      ]);
    }
  });
});

describe("relatório de treinamentos", () => {
  const ontem = somarDias(hoje, -1);
  // Doze meses depois disto cai daqui a uns quinze dias: "vence em 30 dias".
  const quaseUmAno = somarDias(hoje, -350);
  const antiga = somarDias(hoje, -400);
  const dia = (d: string) => d.split("-").reverse().join("/");
  /** As células de cada linha, sem as aspas. */
  const celulas = async (ator: Ator, qual: Relatorio, filtros = {}) =>
    (await linhas(ator, qual, filtros)).map((l) => l.replaceAll('"', ""));
  const com = (ator: Ator, ...outros: Ator[]): Ator => ({
    ...ator,
    concessoes: [ator, ...outros].flatMap((o) => o.concessoes),
  });
  let t: Empresa;
  let ana: Ator;
  let beto: Ator;
  let gil: Ator;
  let sueli: Ator;
  /** Vê e gera tudo: poupa a cota de arquivos da dona. */
  let tudo: Ator;
  let outroTudo: Ator;
  let brigada = "";
  let aberta = "";

  beforeAll(async () => {
    t = await empresa();
    ana = await pessoa(t, ["equipamentos.ver"], t.sede.id, "Ana");
    beto = await pessoa(t, ["equipamentos.ver"], t.anexo.id, "Beto");
    gil = await pessoa(t, ["equipamentos.ver"], undefined, "Gil");
    sueli = await pessoa(t, ["equipamentos.ver"], t.sede.id, "Sueli");
    tudo = await pessoa(t, [...TIRA, "brigada.treinamentos"]);
    outroTudo = await pessoa(t, TIRA);
    const tipo = async (nome: string, validadeMeses: number | null) =>
      (await treinos.criarTipo(t.ator, { nome, validadeMeses }, ip)).id;
    brigada = await tipo("=Brigada", 12);
    const socorros = await tipo("Socorros", null);
    const antigo = await tipo("Antigo", 12);
    /** Uma turma, com os presentes marcados e, se pedido, fechada. */
    const turma = async (
      dados: Partial<treinos.DadosDoTreinamento>,
      inscritos: Ator[],
      presentes: Ator[],
      fim: "fechar" | "cancelar" | "deixar" = "fechar",
    ) => {
      const { id } = await treinos.criarTreinamento(
        t.ator,
        {
          chave: randomUUID(),
          tipoId: brigada,
          data: ontem,
          cargaHoraria: 4,
          participantes: inscritos.map((i) => i.membroId),
          ...dados,
        },
        ip,
      );
      if (presentes.length > 0) {
        await treinos.marcarPresenca(
          t.ator,
          {
            id,
            membroIds: presentes.map((i) => i.membroId),
            presenca: "presente",
          },
          ip,
        );
      }
      if (fim === "fechar") await treinos.fecharTreinamento(t.ator, { id }, ip);
      if (fim === "cancelar") {
        await treinos.cancelarTreinamento(t.ator, { id }, ip);
      }
      return id;
    };
    const naSede = { unidadeId: t.unidadeId, edificacaoId: t.sede.id };
    const noAnexo = { unidadeId: t.unidadeId, edificacaoId: t.anexo.id };
    // 1: da Sede, antiga: o certificado da Ana venceu. Instrutor da empresa.
    await turma(
      { ...naSede, data: antiga, instrutorId: gil.membroId },
      [ana, beto],
      [ana],
    );
    // 2: do Anexo, de ontem, com instrutor de fora: o do Beto está em dia.
    await turma({ ...noAnexo, instrutorNome: "=Externo" }, [ana, beto], [beto]);
    // 3: da empresa inteira: o do Gil vence em breve; a Sueli vai ser suspensa.
    await turma(
      { data: quaseUmAno, instrutorNome: "Bombeiro" },
      [gil, sueli],
      [gil, sueli],
    );
    // 4: da Sede, tipo sem validade, com instrutor que é do Anexo.
    await turma(
      { ...naSede, tipoId: socorros, instrutorId: beto.membroId },
      [ana],
      [ana],
    );
    // 5: da Sede, de hoje, ainda aberta: presença em turma aberta não vale.
    aberta = await turma(
      { ...naSede, data: hoje, instrutorNome: "Bombeiro" },
      [ana],
      [ana],
      "deixar",
    );
    // 6: do Anexo, cancelada.
    await turma(
      { ...noAnexo, instrutorNome: "Bombeiro" },
      [beto],
      [],
      "cancelar",
    );
    // 7: da Sede, de um tipo que depois foi arquivado.
    await turma(
      { ...naSede, tipoId: antigo, instrutorNome: "Bombeiro" },
      [ana],
      [ana],
    );
    await treinos.editarTipo(
      t.ator,
      {
        id: antigo,
        nome: "Antigo",
        validadeMeses: 12,
        versao: 1,
        arquivado: true,
      },
      ip,
    );
    await comContexto(t.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso" })
        .where(eq(membro.id, sueli.membroId)),
    );
  }, 120_000);

  it("turmas: uma linha por turma, com as contagens e sem a lista de presença", async () => {
    const r = await exportarRelatorio(t.ator, "turmas", {}, ip);
    expect(r.conteudo.split("\r\n")[0]).toBe(
      '\uFEFF"Data";"Tipo";"Lugar";"Instrutor";"Situação";"Inscritos";"Presentes"',
    );
    expect(r.arquivo).toBe(`turmas-${hoje}.csv`);
    expect([r.linhas, r.total, r.aviso]).toEqual([7, 7, undefined]);
    const lidas = await celulas(t.ator, "turmas");
    // A mais nova primeiro; as de ontem, entre si, em qualquer ordem.
    expect(lidas[0]).toBe(
      `${dia(hoje)};'=Brigada;Matriz > Sede;Bombeiro;Aberto;1;1`,
    );
    expect(lidas.slice(1, 5).sort()).toEqual(
      [
        `${dia(ontem)};'=Brigada;Matriz > Anexo;'=Externo;Fechado;2;1`,
        `${dia(ontem)};Socorros;Matriz > Sede;Beto;Fechado;1;1`,
        `${dia(ontem)};'=Brigada;Matriz > Anexo;Bombeiro;Cancelado;1;0`,
        `${dia(ontem)};Antigo;Matriz > Sede;Bombeiro;Fechado;1;1`,
      ].sort(),
    );
    expect(lidas.slice(5)).toEqual([
      `${dia(quaseUmAno)};'=Brigada;Empresa inteira;Bombeiro;Fechado;2;2`,
      `${dia(antiga)};'=Brigada;Matriz > Sede;Gil;Fechado;2;1`,
    ]);
    // Ninguém da lista de presença sai pelo nome.
    expect(r.conteudo).not.toContain("Ana");
    expect(r.conteudo).not.toContain("Sueli");
  });

  it("turmas: filtra por dia, situação e lugar, e recusa o que não usa", async () => {
    const quantas = async (filtros: object) =>
      (await linhas(tudo, "turmas", filtros)).length;
    expect(await quantas({ de: ontem })).toBe(5);
    expect(await quantas({ ate: quaseUmAno })).toBe(2);
    expect(await quantas({ de: quaseUmAno, ate: quaseUmAno })).toBe(1);
    expect(await quantas({ situacao: "cancelado" })).toBe(1);
    expect(await quantas({ situacao: "aberto" })).toBe(1);
    expect(await quantas({ edificacaoId: t.anexo.id })).toBe(2);
    // A unidade não traz a turma da empresa inteira.
    expect(await quantas({ unidadeId: t.unidadeId })).toBe(6);
    for (const [qual, filtros, frase] of [
      ["turmas", { tipo: "extintor" }, "Este relatório não usa esse filtro."],
      ["turmas", { situacao: "publicada" }, "Esta situação não existe."],
      ["certificados", { de: hoje }, "Este relatório não usa esse filtro."],
      ["certificados", { situacao: "fechado" }, "Esta situação não existe."],
    ] as const) {
      expect(
        await recusa(() => exportarRelatorio(tudo, qual, filtros, ip)),
      ).toBe(frase);
    }
  });

  it("turmas: teto com aviso, e ficam as mais novas", async () => {
    const r = await exportarRelatorio(tudo, "turmas", {}, ip, { teto: 5 });
    expect([r.linhas, r.total]).toEqual([5, 7]);
    expect(r.aviso).toMatch("primeiras 5 linhas de 7; ficaram de fora 2.");
    expect(r.conteudo).not.toContain(dia(antiga));
  });

  it("turmas: cada pessoa leva só as do lugar em que vê e gera relatório", async () => {
    const lugares = async (ator: Ator) =>
      (await celulas(ator, "turmas")).map((l) => l.split(";")[2]).sort();
    // Vê e gera na Sede: as quatro de lá. O instrutor que é só do Anexo sai
    // sem nome; o da empresa inteira vale na Sede e sai.
    const daSede = await doPredio(t, t.sede.id);
    const dele = await celulas(daSede, "turmas");
    expect(dele.map((l) => l.split(";")[2])).toEqual(
      Array(4).fill("Matriz > Sede"),
    );
    expect(dele.map((l) => l.split(";")[3]).sort()).toEqual([
      "",
      "Bombeiro",
      "Bombeiro",
      "Gil",
    ]);
    // Cuidar dos treinamentos serve no lugar de ver a brigada, mas não mostra
    // o nome de ninguém da empresa: só o instrutor de fora.
    const cuida = await pessoa(t, [
      "brigada.treinamentos",
      "relatorios.gerar",
      "relatorios.exportar",
    ]);
    const dela = await celulas(cuida, "turmas");
    expect(dela).toHaveLength(7);
    expect(dela.map((l) => l.split(";")[3]).sort()).toEqual([
      "",
      "",
      "'=Externo",
      "Bombeiro",
      "Bombeiro",
      "Bombeiro",
      "Bombeiro",
    ]);
    // Vê a brigada toda, mas gera relatório só no Anexo.
    const ve = await pessoa(t, ["brigada.ver", "relatorios.exportar"]);
    const gera = await pessoa(t, ["relatorios.gerar"], t.anexo.id);
    expect(await lugares(com(ve, gera))).toEqual(
      Array(2).fill("Matriz > Anexo"),
    );
    // Ver só na Sede e gerar só no Anexo: nenhuma turma tem os dois.
    const veSede = await pessoa(t, ["brigada.ver"], t.sede.id);
    const exporta = await pessoa(t, ["relatorios.exportar"]);
    expect(await lugares(com(veSede, exporta, gera))).toEqual([]);
    // Estar na lista, sem ver a brigada, não põe a turma no arquivo.
    const inscrita = await pessoa(t, [
      "equipamentos.ver",
      "relatorios.gerar",
      "relatorios.exportar",
    ]);
    await treinos.mudarParticipantes(
      t.ator,
      { id: aberta, entram: [inscrita.membroId], saem: [] },
      ip,
    );
    expect(
      await recusa(() => exportarRelatorio(inscrita, "turmas", {}, ip)),
    ).toBe(SEM_PERMISSAO);
    expect(podeExportarRelatorio(inscrita, "turmas")).toBe(false);
    expect(podeExportarRelatorio(cuida, "turmas")).toBe(true);
    // Sem exportar na empresa inteira, nada.
    expect(
      await recusa(() =>
        exportarRelatorio(com(ve, gera, veSede), "turmas", {}, ip),
      ),
    ).toBe("ok");
    const semExportar = await pessoa(t, GERA);
    expect(
      await recusa(() => exportarRelatorio(semExportar, "turmas", {}, ip)),
    ).toBe(SEM_PERMISSAO);
  });

  it("certificados: o mais recente de cada pessoa em cada curso, com a conta dos alertas", async () => {
    const r = await exportarRelatorio(t.ator, "certificados", {}, ip);
    expect(r.conteudo.split("\r\n")[0]).toBe(
      '\uFEFF"Pessoa";"Curso";"Concluído em";"Vence em";"Situação"',
    );
    expect(r.arquivo).toBe(`certificados-${hoje}.csv`);
    const lidas = await celulas(t.ator, "certificados");
    // A presença em turma aberta não renovou o da Ana; a Sueli, suspensa, e o
    // tipo arquivado não saem.
    const vence = (d: string) => dia(somarMeses(d, 12));
    expect(lidas).toEqual([
      `Ana;'=Brigada;${dia(antiga)};${vence(antiga)};Vencido`,
      `Ana;Socorros;${dia(ontem)};;Em dia`,
      `Beto;'=Brigada;${dia(ontem)};${vence(ontem)};Em dia`,
      `Gil;'=Brigada;${dia(quaseUmAno)};${vence(quaseUmAno)};Vence em 30 dias`,
    ]);
    expect([r.linhas, r.total]).toEqual([4, 4]);
  });

  it("certificados: filtra por situação e pelo lugar do cargo, com teto e aviso", async () => {
    const quem = async (filtros: object) =>
      (await celulas(outroTudo, "certificados", filtros)).map((l) =>
        l.split(";").slice(0, 2).join(" "),
      );
    expect(await quem({ situacao: "vencido" })).toEqual(["Ana '=Brigada"]);
    expect(await quem({ situacao: "breve" })).toEqual(["Gil '=Brigada"]);
    expect(await quem({ situacao: "em_dia" })).toEqual([
      "Ana Socorros",
      "Beto '=Brigada",
    ]);
    expect(await quem({ edificacaoId: t.anexo.id })).toEqual([
      "Beto '=Brigada",
    ]);
    // A unidade traz quem tem cargo nela; o Gil tem na empresa inteira.
    expect(await quem({ unidadeId: t.unidadeId })).toHaveLength(3);
    const r = await exportarRelatorio(outroTudo, "certificados", {}, ip, {
      teto: 3,
    });
    expect([r.linhas, r.total]).toEqual([3, 4]);
    expect(r.aviso).toMatch("primeiras 3 linhas de 4; ficaram de fora 1.");
    expect(r.conteudo).not.toContain("Gil");
  });

  it("certificados: só de quem a pessoa vê e gera relatório, pelo cargo dado ali", async () => {
    const quem = async (ator: Ator) => [
      ...new Set(
        (await celulas(ator, "certificados")).map((l) => l.split(";")[0]),
      ),
    ];
    // Vê e gera na Sede: a Ana. O Gil tem cargo na empresa inteira, que vem de
    // cima, e o Beto é do Anexo.
    expect(await quem(await doPredio(t, t.sede.id))).toEqual(["Ana"]);
    // Vê a brigada toda e gera só no Anexo: o Beto.
    const ve = await pessoa(t, ["brigada.ver", "relatorios.exportar"]);
    const gera = await pessoa(t, ["relatorios.gerar"], t.anexo.id);
    expect(await quem(com(ve, gera))).toEqual(["Beto"]);
    // Ver só na Sede e gerar só no Anexo: ninguém tem os dois.
    const veSede = await pessoa(t, ["brigada.ver"], t.sede.id);
    const exporta = await pessoa(t, ["relatorios.exportar"]);
    expect(await quem(com(veSede, exporta, gera))).toEqual([]);
    // Cuidar dos treinamentos, sem ver a brigada, não tira este.
    const cuida = await pessoa(t, [
      "brigada.treinamentos",
      "relatorios.gerar",
      "relatorios.exportar",
    ]);
    expect(
      await recusa(() => exportarRelatorio(cuida, "certificados", {}, ip)),
    ).toBe(SEM_PERMISSAO);
    expect(podeExportarRelatorio(cuida, "certificados")).toBe(false);
    // Nem a própria pessoa leva o dela sem ver e gerar no lugar do cargo.
    expect(await quem(com(ana, ve, gera))).toEqual(["Beto"]);
  });

  it("certificados: quem ficou sem cargo só sai para quem vê e gera na empresa inteira", async () => {
    // Uma pessoa com certificado e sem cargo nenhum: a tela "Situação das
    // pessoas" a mostra a quem vê a brigada toda.
    const semCargo = await pessoa(t, ["equipamentos.ver"], undefined, "Zeca");
    const { id } = await treinos.criarTreinamento(
      t.ator,
      {
        chave: randomUUID(),
        tipoId: brigada,
        data: ontem,
        cargaHoraria: 4,
        instrutorNome: "Bombeiro",
        participantes: [semCargo.membroId],
      },
      ip,
    );
    await treinos.marcarPresenca(
      t.ator,
      { id, membroIds: [semCargo.membroId], presenca: "presente" },
      ip,
    );
    await treinos.fecharTreinamento(t.ator, { id }, ip);
    await comContexto(t.ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, semCargo.membroId)),
    );
    const quem = async (ator: Ator, filtros = {}) =>
      (await celulas(ator, "certificados", filtros)).map(
        (l) => l.split(";")[0],
      );
    const veEGera = await pessoa(t, TIRA);
    expect(await quem(veEGera)).toContain("Zeca");
    // Com filtro de lugar ela não é de lugar nenhum.
    expect(await quem(veEGera, { unidadeId: t.unidadeId })).not.toContain(
      "Zeca",
    );
    // Quem vê e gera só num prédio não a leva.
    expect(await quem(await doPredio(t, t.sede.id))).not.toContain("Zeca");
    // Ver a brigada toda e gerar só num prédio também não.
    const ve = await pessoa(t, ["brigada.ver", "relatorios.exportar"]);
    const gera = await pessoa(t, ["relatorios.gerar"], t.sede.id);
    expect(await quem(com(ve, gera))).not.toContain("Zeca");
  });

  it("a folha de turmas e de certificados traz as linhas do CSV, e o lugar só para quem alcança", async () => {
    const todo = await pessoa(t, [...TIRA, "brigada.treinamentos"]);
    const daSede = await doPredio(t, t.sede.id);
    const quantas = [];
    for (const quem of [todo, daSede]) {
      const turmas = await confereAFolha(quem, "turmas");
      expect(turmas.colunas).toEqual([
        "Data",
        "Tipo",
        "Lugar",
        "Instrutor",
        "Situação",
        "Inscritos",
        "Presentes",
      ]);
      expect(turmas.colunasNoCsv).toBe(7);
      const certificados = await confereAFolha(quem, "certificados");
      expect(certificados.colunas).toEqual([
        "Pessoa",
        "Curso",
        "Concluído em",
        "Vence em",
        "Situação",
      ]);
      expect(certificados.colunasNoCsv).toBe(5);
      quantas.push([turmas.linhas.length, certificados.linhas.length]);
    }
    // Quem vê só a Sede leva menos, e leva alguma coisa.
    expect(quantas[1][0]).toBeGreaterThan(0);
    expect(quantas[1][0]).toBeLessThan(quantas[0][0]);
    expect(quantas[1][1]).toBeGreaterThan(0);
    expect(quantas[1][1]).toBeLessThan(quantas[0][1]);
    const comFiltro = await folhaDoRelatorio(
      todo,
      "turmas",
      { de: ontem, ate: hoje, situacao: "fechado", edificacaoId: t.anexo.id },
      ip,
    );
    expect(comFiltro.cabecalho).toMatchObject({
      relatorio: "turmas de treinamento",
      lugar: "Matriz > Anexo",
      filtros: [
        {
          rotulo: "Período (dia do treinamento)",
          valor: `de ${dia(ontem)} a ${dia(hoje)}`,
        },
        { rotulo: "Situação", valor: "Fechado" },
      ],
    });
    // Certificado não tem período: a linha do período não aparece.
    expect(
      (await folhaDoRelatorio(todo, "certificados", { situacao: "breve" }, ip))
        .cabecalho.filtros,
    ).toEqual([{ rotulo: "Situação", valor: "Vence em 30 dias" }]);
    for (const qual of ["turmas", "certificados"] as const) {
      const folha = await folhaDoRelatorio(
        daSede,
        qual,
        { edificacaoId: t.anexo.id },
        ip,
      );
      expect([folha.cabecalho.lugar, folha.linhas]).toEqual([
        "Lugar não encontrado",
        [],
      ]);
    }
    // Quem cuida dos treinamentos na Sede, sem ver a brigada, alcança a Sede
    // nas turmas; certificado pede ver a brigada, e não sai.
    const soTreina = com(
      await pessoa(t, ["brigada.treinamentos", "relatorios.gerar"], t.sede.id),
      await pessoa(t, ["relatorios.exportar"]),
    );
    expect(
      (
        await folhaDoRelatorio(
          soTreina,
          "turmas",
          { edificacaoId: t.sede.id },
          ip,
        )
      ).cabecalho.lugar,
    ).toBe("Matriz > Sede");
    expect(
      await recusa(() => folhaDoRelatorio(soTreina, "certificados", {}, ip)),
    ).toBe(SEM_PERMISSAO);
  });

  it("outra empresa não leva turma nem certificado daqui, nem pelo filtro de lugar", async () => {
    const b = await empresa();
    for (const qual of ["turmas", "certificados"] as const) {
      expect(await linhas(b.ator, qual)).toEqual([]);
      expect(await linhas(b.ator, qual, { edificacaoId: t.sede.id })).toEqual(
        [],
      );
      expect(await linhas(b.ator, qual, { unidadeId: t.unidadeId })).toEqual(
        [],
      );
    }
  });

  it("grava a auditoria com os filtros e as contagens, sem nome de ninguém", async () => {
    const b = await empresa();
    await exportarRelatorio(b.ator, "turmas", { situacao: "fechado" }, ip);
    await exportarRelatorio(
      b.ator,
      "certificados",
      { situacao: "vencido" },
      ip,
    );
    const registros = await comContexto(b.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "relatorio.exportado"))
        .orderBy(auditoria.criadoEm),
    );
    expect(registros.map((r) => r.dados)).toEqual([
      { relatorio: "turmas", situacao: "fechado", linhas: 0, total: 0 },
      { relatorio: "certificados", situacao: "vencido", linhas: 0, total: 0 },
    ]);
    const { itens } = await listarAuditoria(b.ator, {});
    expect(
      itens
        .filter((i) => i.acao === "relatorio.exportado")
        .map((i) => i.campos.alvo)
        .sort(),
    ).toEqual(["certificados de treinamento", "turmas de treinamento"]);
  });
});

describe("folha de impressão", () => {
  let f: Empresa;
  let doSede: Ator;
  const exportadas = (e: Empresa) =>
    comContexto(e.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "relatorio.exportado"))
        .orderBy(auditoria.criadoEm),
    );
  /** As células de uma linha do CSV, sem as aspas. */
  const celulas = (linha: string) =>
    [...linha.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
      m[1].replaceAll('""', '"'),
    );
  const ENGANOSO = "<b>=1+1</b>\u202Ef\u200Bi\u200Em\u200F";
  /** Os dois primeiros que tiveram folha: os testes daqui nasceram com eles. */
  const DA_RONDA = ["inspecoes", "nao-conformidades"] as const;

  beforeAll(async () => {
    f = await empresa();
    await planejar(f);
    await inspecionar(f, [f.sede.equipamento, f.anexo.equipamento]);
    await abrirEm(f, [f.sede.equipamento, f.anexo.equipamento]);
    // Um título com cara de HTML, de fórmula e com inversor de direção.
    await comContexto(f.ator, (tx) =>
      tx
        .update(naoConformidade)
        .set({ titulo: ENGANOSO })
        .where(eq(naoConformidade.equipamentoId, f.sede.equipamento)),
    );
    doSede = await doPredio(f, f.sede.id);
  }, 60_000);

  it("as linhas são as do CSV, com as colunas do papel, para quem vê tudo e para quem vê um prédio", async () => {
    for (const quem of [f.ator, doSede]) {
      for (const qual of DA_RONDA) {
        const csv = (await exportarRelatorio(quem, qual, {}, ip)).conteudo
          .trimEnd()
          .split("\r\n")
          .map(celulas);
        const folha = await folhaDoRelatorio(quem, qual, {}, ip);
        const indices = folha.colunas.map((c) => csv[0].indexOf(c));
        expect(indices.every((i) => i >= 0)).toBe(true);
        expect(folha.colunasNoCsv).toBe(csv[0].length);
        expect(folha.colunas).toEqual(
          qual === "inspecoes"
            ? [
                "Data",
                "Código",
                "Tipo",
                "Edificação",
                "Pavimento",
                "Resultado",
                "Itens não conformes",
                "Quem fez",
              ]
            : [
                "Número",
                "Aberta em",
                "Situação",
                "Gravidade",
                "Problema",
                "Código",
                "Edificação",
                "Responsável",
                "Prazo",
              ],
        );
        expect(folha.colunas.length).toBeLessThan(csv[0].length);
        // No CSV a célula perigosa leva apóstrofo; no papel sai como é, sem
        // o caractere que não se vê.
        const noPapel = (c: string) =>
          c.replace(/^'/, "").replace(/[\u200B\u200E\u200F\u202E]/g, " ");
        expect(folha.linhas).toEqual(
          csv.slice(1).map((l) => indices.map((i) => noPapel(l[i]))),
        );
        expect(folha.linhas).toHaveLength(quem === f.ator ? 2 : 1);
        expect(folha.total).toBe(folha.linhas.length);
        expect(folha.cortado).toBe(false);
        expect(folha.aviso).toBeUndefined();
      }
    }
  });

  it("a célula sai como texto cru: nem escapada, nem com apóstrofo, nem com o invisível", async () => {
    const folha = await folhaDoRelatorio(f.ator, "nao-conformidades", {}, ip);
    const problema = folha.colunas.indexOf("Problema");
    expect(folha.linhas.map((l) => l[problema]).sort()).toEqual(
      ["-lacre rompido", "<b>=1+1</b> f i m "].sort(),
    );
    for (const celula of [...folha.colunas, ...folha.linhas.flat()]) {
      expect(typeof celula).toBe("string");
    }
  });

  it("o cabeçalho vem do servidor: empresa, lugar, filtros em palavras, quem gerou e quando", async () => {
    const autora = await pessoa(f, TIRA, undefined, "Gera Folha");
    const folha = await folhaDoRelatorio(
      autora,
      "nao-conformidades",
      {
        de: "2026-01-02",
        ate: "2026-12-31",
        tipo: "extintor",
        situacao: "aberta",
      },
      ip,
    );
    expect(folha.cabecalho).toEqual({
      empresa: "Relatórios",
      relatorio: "não-conformidades",
      lugar: "Todos os lugares que você alcança",
      filtros: [
        { rotulo: "Período (abertura)", valor: "de 02/01/2026 a 31/12/2026" },
        { rotulo: "Tipo de equipamento", valor: "Extintor" },
        { rotulo: "Situação", valor: "Aberta" },
      ],
      quemGerou: "Gera Folha",
      geradoEm: expect.stringMatching(/^\d\d\/\d\d\/\d{4} \d\d:\d\d$/),
    });
    const periodo = async (filtros: object) =>
      (await folhaDoRelatorio(f.ator, "inspecoes", filtros, ip)).cabecalho
        .filtros;
    expect(await periodo({})).toEqual([
      { rotulo: "Período (recebida em)", valor: "Todo o período" },
    ]);
    expect((await periodo({ de: "2026-03-01" }))[0].valor).toBe(
      "a partir de 01/03/2026",
    );
    expect((await periodo({ ate: "2026-03-01" }))[0].valor).toBe(
      "até 01/03/2026",
    );
  });

  it("o nome do lugar só sai para quem o alcança; oculto, de outra empresa e inexistente respondem igual", async () => {
    const lugar = async (quem: Ator, filtros: object) => {
      const folha = await folhaDoRelatorio(quem, "inspecoes", filtros, ip);
      return [folha.cabecalho.lugar, folha.linhas.length];
    };
    expect(await lugar(f.ator, { edificacaoId: f.sede.id })).toEqual([
      "Matriz > Sede",
      1,
    ]);
    expect(await lugar(f.ator, { unidadeId: f.unidadeId })).toEqual([
      "Matriz",
      2,
    ]);
    expect(await lugar(doSede, { edificacaoId: f.sede.id })).toEqual([
      "Matriz > Sede",
      1,
    ]);
    // A unidade do prédio dela, ela já vê nas linhas.
    expect(await lugar(doSede, { unidadeId: f.unidadeId })).toEqual([
      "Matriz",
      1,
    ]);
    const semLugar = ["Lugar não encontrado", 0];
    expect(await lugar(doSede, { edificacaoId: f.anexo.id })).toEqual(semLugar);
    expect(await lugar(doSede, { edificacaoId: randomUUID() })).toEqual(
      semLugar,
    );
    expect(await lugar(doSede, { edificacaoId: a.sede.id })).toEqual(semLugar);
    expect(await lugar(f.ator, { unidadeId: a.unidadeId })).toEqual(semLugar);
    // Vê as rondas na empresa inteira, mas só gera relatório na Sede: o nome
    // do Anexo não sai, porque o relatório dele ela não tira.
    const veTudo = await pessoa(f, ["rondas.ver", "relatorios.exportar"]);
    const geraNaSede = await pessoa(f, ["relatorios.gerar"], f.sede.id);
    const misto = {
      ...veTudo,
      concessoes: [...veTudo.concessoes, ...geraNaSede.concessoes],
    };
    expect(await lugar(misto, { edificacaoId: f.sede.id })).toEqual([
      "Matriz > Sede",
      1,
    ]);
    expect(await lugar(misto, { edificacaoId: f.anexo.id })).toEqual(semLugar);
    // Prédio que não é da unidade pedida.
    expect(
      await lugar(f.ator, { unidadeId: randomUUID(), edificacaoId: f.sede.id }),
    ).toEqual(semLugar);
  });

  it("não leva CPF nem e-mail de ninguém, nem de quem gerou", async () => {
    const conta = await comContexto(f.ator, (tx) =>
      tx.select().from(user).where(eq(user.id, f.ator.usuarioId)),
    );
    for (const qual of DA_RONDA) {
      const texto = JSON.stringify(
        await folhaDoRelatorio(f.ator, qual, {}, ip),
      );
      expect(texto).not.toContain(conta[0].email);
      expect(texto).not.toContain("@");
    }
  });

  it("soma no mesmo limite por hora do CSV, e grava a mesma ação com o formato", async () => {
    const e = await empresa();
    await comContexto(e.ator, async (tx) => {
      for (let i = 0; i < 18; i++) {
        await registrarAuditoria(tx, {
          organizacaoId: e.ator.organizacaoId,
          atorUsuarioId: e.ator.usuarioId,
          acao: "relatorio.exportado",
          alvoTipo: "relatorio",
          ip,
        });
      }
    });
    await exportarRelatorio(e.ator, "equipamentos", {}, ip);
    await folhaDoRelatorio(
      e.ator,
      "inspecoes",
      { edificacaoId: e.sede.id },
      ip,
    );
    const cheio =
      "Você já exportou muitas vezes. Tente de novo daqui a uma hora.";
    expect(
      await recusa(() => folhaDoRelatorio(e.ator, "inspecoes", {}, ip)),
    ).toBe(cheio);
    expect(
      await recusa(() => exportarRelatorio(e.ator, "equipamentos", {}, ip)),
    ).toBe(cheio);
    const registros = await exportadas(e);
    expect(registros).toHaveLength(20);
    expect(registros.slice(-2).map((r) => r.dados)).toEqual([
      { relatorio: "equipamentos", linhas: 2, total: 2 },
      {
        relatorio: "inspecoes",
        edificacaoId: e.sede.id,
        linhas: 0,
        total: 0,
        formato: "impressao",
      },
    ]);
    expect(registros.at(-1)).toMatchObject({
      atorUsuarioId: e.ator.usuarioId,
      alvoTipo: "relatorio",
      ip,
    });
    const { itens } = await listarAuditoria(e.ator, {});
    expect(
      itens
        .filter((i) => i.acao === "relatorio.exportado")
        .slice(0, 2)
        .map((i) => i.campos),
    ).toEqual([
      { alvo: "inspeções", registros: 0, paraImprimir: true },
      { alvo: "equipamentos", registros: 2 },
    ]);
  });

  it("com a trava de outro arquivo na empresa, a folha também espera", async () => {
    const outro = new Client({ connectionString: urlDoDono() });
    await outro.connect();
    onTestFinished(() => outro.end());
    await outro.query("begin");
    await outro.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `exportar:${f.ator.organizacaoId}`,
    ]);
    const antes = (await exportadas(f)).length;
    expect(
      await recusa(() => folhaDoRelatorio(f.ator, "inspecoes", {}, ip)),
    ).toBe("Já há um arquivo sendo gerado. Espere terminar.");
    expect(await exportadas(f)).toHaveLength(antes);
  });

  it("teto com o corte dito na folha", async () => {
    expect(LINHAS_NA_FOLHA).toBe(2_000);
    const folha = await folhaDoRelatorio(f.ator, "inspecoes", {}, ip, {
      teto: 1,
    });
    expect([folha.linhas.length, folha.total, folha.cortado]).toEqual([
      1,
      2,
      true,
    ]);
    expect(folha.aviso).toBe(
      "Saíram as primeiras 1 linhas de 2; ficaram de fora 1. Use os filtros para pegar o restante.",
    );
  });

  it("todo relatório tem folha; nome que não existe, falta de permissão e filtro estranho recusam sem gravar", async () => {
    const antes = (await exportadas(f)).length;
    // Só as exigências ficam sem folha: o texto não cabe num A4.
    expect([...RELATORIOS_NA_FOLHA].sort()).toEqual(
      RELATORIOS.filter((q) => q !== "exigencias").sort(),
    );
    expect(
      await recusa(() =>
        folhaDoRelatorio(f.ator, "outro" as Relatorio, {}, ip),
      ),
    ).toBe("Este relatório ainda não tem folha de impressão.");
    const soGera = await pessoa(f, GERA);
    const soTira = await pessoa(f, ["relatorios.exportar"]);
    for (const quem of [soGera, soTira]) {
      for (const qual of RELATORIOS_NA_FOLHA) {
        expect(await recusa(() => folhaDoRelatorio(quem, qual, {}, ip))).toBe(
          SEM_PERMISSAO,
        );
      }
    }
    expect(
      await recusa(() =>
        folhaDoRelatorio(f.ator, "inspecoes", { situacao: "aberta" }, ip),
      ),
    ).toBe("Este relatório não usa esse filtro.");
    expect(await exportadas(f)).toHaveLength(antes);
  });

  it("equipamentos e pessoas: as linhas do CSV com as colunas do papel, e o e-mail não vai ao papel", async () => {
    // Dá cargo: vê os e-mails em Pessoas e no CSV.
    const veContatos = await pessoa(f, [...TIRA, "empresa.atribuir"]);
    const daSede = await doPredio(f, f.sede.id);
    expect(
      (await exportarRelatorio(veContatos, "pessoas", {}, ip)).conteudo,
    ).toContain("@");
    const quantos = [];
    for (const quem of [veContatos, daSede]) {
      const equipamentos = await confereAFolha(quem, "equipamentos");
      expect(equipamentos.colunas).toEqual([
        "Código",
        "Tipo",
        "Descrição",
        "Situação",
        "Edificação",
        "Local",
        "Situação do prazo",
      ]);
      const pessoas = await confereAFolha(quem, "pessoas");
      expect(pessoas.colunas).toEqual([
        "Nome",
        "Situação",
        "Cargo",
        "Onde vale",
      ]);
      expect(pessoas.colunasNoCsv).toBe(5);
      expect(JSON.stringify(pessoas)).not.toContain("@");
      quantos.push([equipamentos.linhas.length, pessoas.linhas.length]);
    }
    expect(quantos[0][0]).toBe(2);
    expect(quantos[1][0]).toBe(1);
    expect(quantos[1][1]).toBeGreaterThan(0);
    expect(quantos[1][1]).toBeLessThan(quantos[0][1]);
    // Sem período nestes dois: a linha do período não aparece.
    const comFiltro = await folhaDoRelatorio(
      veContatos,
      "equipamentos",
      { situacao: "em_uso", tipo: "extintor", edificacaoId: f.sede.id },
      ip,
    );
    expect(comFiltro.cabecalho).toMatchObject({
      relatorio: "equipamentos",
      lugar: "Matriz > Sede",
      filtros: [
        { rotulo: "Tipo de equipamento", valor: "Extintor" },
        { rotulo: "Situação", valor: "Em uso" },
      ],
    });
    const dePessoas = await folhaDoRelatorio(
      daSede,
      "pessoas",
      { edificacaoId: f.anexo.id },
      ip,
    );
    expect([
      dePessoas.cabecalho.filtros,
      dePessoas.cabecalho.lugar,
      dePessoas.linhas,
    ]).toEqual([[], "Lugar não encontrado", []]);
  });

  it("inspeção feita sem sinal: o papel segue com as mesmas colunas, e o cabeçalho diz quantas são", async () => {
    const e = await empresa();
    await planejar(e);
    await inspecionar(e, [e.sede.equipamento, e.anexo.equipamento]);
    const colunas = [
      "Data",
      "Código",
      "Tipo",
      "Edificação",
      "Pavimento",
      "Resultado",
      "Itens não conformes",
      "Quem fez",
    ];
    const periodo = {
      rotulo: "Período (recebida em)",
      valor: "Todo o período",
    };
    const antes = await confereAFolha(e.ator, "inspecoes");
    expect(antes.colunas).toEqual(colunas);
    expect(antes.cabecalho.filtros).toEqual([periodo]);
    // Uma das duas veio da fila, feita uma hora antes de chegar.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    onTestFinished(() => dono.end());
    const marcar = (equipamento: string) =>
      dono.query(
        `update inspecao set origem = 'fila', feita_em = criado_em - interval '1 hour'
          where equipamento_id = $1`,
        [equipamento],
      );
    await marcar(e.sede.equipamento);
    const depois = await confereAFolha(e.ator, "inspecoes");
    expect(depois.colunas).toEqual(colunas);
    expect(depois.colunasNoCsv).toBe(17);
    expect(depois.cabecalho.filtros).toEqual([
      periodo,
      {
        rotulo: "Sem sinal",
        valor:
          "1 inspeção desta folha foi feita sem sinal: a data mostrada é a de chegada ao sistema; a hora em que foi feita está no CSV.",
      },
    ]);
    await marcar(e.anexo.equipamento);
    const asDuas = await folhaDoRelatorio(e.ator, "inspecoes", {}, ip);
    expect(asDuas.cabecalho.filtros[1].valor).toBe(
      "2 inspeções desta folha foram feitas sem sinal: a data mostrada é a de chegada ao sistema; a hora em que foi feita está no CSV.",
    );
    // Conta só as que estão na folha: com o filtro de um prédio, uma.
    const soASede = await folhaDoRelatorio(
      e.ator,
      "inspecoes",
      { edificacaoId: e.sede.id },
      ip,
    );
    expect(soASede.cabecalho.filtros[1].valor).toMatch(/^1 inspeção desta/);
  });

  it("outra empresa não leva nada daqui, nem pelo filtro de lugar", async () => {
    for (const qual of DA_RONDA) {
      const folha = await folhaDoRelatorio(
        a.ator,
        qual,
        { edificacaoId: f.sede.id },
        ip,
      );
      expect([folha.linhas, folha.total, folha.cabecalho.lugar]).toEqual([
        [],
        0,
        "Lugar não encontrado",
      ]);
      expect(folha.cabecalho.empresa).toBe("Relatórios");
    }
  });
});
