import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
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
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { arquivarUnidade, criarUnidade } from "@/modulos/estrutura/unidades";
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
import { prediosSemAvcb } from "@/modulos/regularizacao/consulta";
import * as docs from "@/modulos/regularizacao/operacoes";
import * as processos from "@/modulos/regularizacao/processos";
import { exportarRelatorio, folhaDoRelatorio } from "./consulta";
import {
  type FiltrosDoRelatorio,
  SITUACOES_DO_PREDIO_NO_RELATORIO,
} from "./tipos";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();
const br = (d: string) => d.split("-").reverse().join("/");

let dono: Client;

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

type Empresa = { ator: Ator; unidadeId: string };

async function empresa(): Promise<Empresa> {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Situação",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(usuarioId);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  return { ator, unidadeId: matriz.id };
}

const predio = async (e: Empresa, nome: string, unidadeId = e.unidadeId) =>
  (
    await criarEdificacao(
      e.ator,
      { unidadeId, nome, pavimentos: ["Térreo"] },
      ip,
    )
  ).id;

const documento = async (
  e: Empresa,
  edificacaoId: string,
  tipo: "avcb" | "clcb",
  numero: string,
  venceEm?: string,
  substituiId?: string,
) =>
  (
    await docs.registrarDocumento(
      e.ator,
      {
        chave: randomUUID(),
        edificacaoId,
        tipo,
        numero,
        venceEm,
        substituiId,
        substituiVersao: substituiId ? 1 : undefined,
      },
      ip,
    )
  ).id;

const arquivar = (e: Empresa, id: string) =>
  docs.arquivarDocumento(e.ator, id, { versao: 1 }, ip);

const processo = async (
  e: Empresa,
  edificacaoId: string,
  tipo: "pscip" | "avcb" | "clcb",
  protocolo: string,
) =>
  (
    await processos.abrirProcesso(
      e.ator,
      { chave: randomUUID(), edificacaoId, tipo, protocolo },
      ip,
    )
  ).id;

/** As linhas do CSV, sem o cabeçalho, já em células. */
async function linhas(ator: Ator, filtros: FiltrosDoRelatorio = {}) {
  const r = await exportarRelatorio(ator, "predios", filtros, ip);
  const [cabecalho, ...resto] = r.conteudo
    .slice(1)
    .split("\r\n")
    .filter(Boolean)
    .map((l) =>
      [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
        m[1].replaceAll('""', '"'),
      ),
    );
  return resto.map((celulas) =>
    Object.fromEntries(cabecalho.map((nome, i) => [nome, celulas[i]])),
  );
}

const nomes = async (ator: Ator, filtros: FiltrosDoRelatorio = {}) =>
  (await linhas(ator, filtros)).map((l) => l.Edificação).sort();

/** Alguém com um cargo próprio, num prédio ou na empresa inteira. */
async function pessoa(e: Empresa, permissoes: string[], edificacaoId?: string) {
  const { id: cargoId } = await criarCargo(
    e.ator,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const usuarioId = await conta();
  const { organizacaoId } = e.ator;
  await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: edificacaoId ? e.unidadeId : null,
      edificacaoId: edificacaoId ?? null,
    });
  });
  return atorDe(usuarioId);
}

const juntar = (...atores: Ator[]) => ({
  ...atores[0],
  concessoes: atores.flatMap((a) => a.concessoes),
});

let a: Empresa;
let filial: string;
const id: Record<string, string> = {};

/** O que cada prédio em uso tem de dizer. */
const ESPERADO = {
  Sem: ["Sem documento", "", ""],
  Vencido: ["Vencido", "AVCB", "VENCIDO"],
  // Com os dois, vale o que vence mais tarde, seja qual for.
  "Dois-CLCB": ["Em dia", "CLCB", "CLCB-LONGE"],
  "Dois-AVCB": ["Em dia", "AVCB", "AVCB-LONGE"],
  "Dois-sem-data": ["Sem vencimento", "CLCB", "CLCB-SEM-DATA"],
  Dispensado: ["Dispensado", "", ""],
  Breve: ["Vence em breve", "CLCB", "VENCE-HOJE"],
  // O substituído e o arquivado venciam mais tarde: não contam.
  Trocado: ["Em dia", "AVCB", "NOVO"],
  Arquivou: ["Em dia", "AVCB", "BOM"],
  "So-arquivado": ["Sem documento", "", ""],
  Galpão: ["Vencido", "CLCB", "DA-FILIAL"],
};

beforeAll(async () => {
  dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
  a = await empresa();
  for (const nome of Object.keys(ESPERADO).filter((n) => n !== "Galpão")) {
    id[nome] = await predio(a, nome);
  }
  filial = (await criarUnidade(a.ator, "Filial", ip)).id;
  id.Galpão = await predio(a, "Galpão", filial);

  const longe = somarDias(hoje, 700);
  const ontem = somarDias(hoje, -1);
  await documento(a, id.Vencido, "avcb", "VENCIDO", ontem);
  await documento(a, id["Dois-CLCB"], "avcb", "AVCB-VELHO", ontem);
  await documento(a, id["Dois-CLCB"], "clcb", "CLCB-LONGE", longe);
  await documento(a, id["Dois-AVCB"], "avcb", "AVCB-LONGE", longe);
  await documento(a, id["Dois-AVCB"], "clcb", "CLCB-VELHO", ontem);
  await documento(a, id["Dois-sem-data"], "avcb", "AVCB-COM-DATA", longe);
  await documento(a, id["Dois-sem-data"], "clcb", "CLCB-SEM-DATA");
  await docs.dispensarAvcb(a.ator, id.Dispensado, ip);
  await documento(a, id.Breve, "clcb", "VENCE-HOJE", hoje);
  const velho = await documento(
    a,
    id.Trocado,
    "avcb",
    "SUBSTITUIDO",
    somarDias(hoje, 900),
  );
  await documento(a, id.Trocado, "avcb", "NOVO", longe, velho);
  await arquivar(
    a,
    await documento(a, id.Arquivou, "avcb", "ERRADO", somarDias(hoje, 900)),
  );
  await documento(a, id.Arquivou, "avcb", "BOM", longe);
  await arquivar(
    a,
    await documento(a, id["So-arquivado"], "avcb", "SUMIDO", longe),
  );
  await documento(a, id.Galpão, "clcb", "DA-FILIAL", ontem);

  // Só o processo em elaboração ou em análise aparece.
  await processo(a, id.Sem, "pscip", "P-ABERTO");
  const concluido = await processo(a, id.Sem, "clcb", "P-CONCLUIDO");
  await processos.atualizarProcesso(
    a.ator,
    concluido,
    { versao: 1, situacao: "concluido", protocolo: "P-CONCLUIDO" },
    ip,
  );
  const fora = await processo(a, id.Sem, "avcb", "P-ARQUIVADO");
  await processos.arquivarProcesso(a.ator, fora, { versao: 1 }, ip);

  // Arquivados (o prédio, ou a unidade dele): não entram.
  const morto = await predio(a, "Predio-arquivado");
  await arquivarEdificacao(a.ator, morto, true, ip);
  const antiga = (await criarUnidade(a.ator, "Antiga", ip)).id;
  await predio(a, "De-unidade-arquivada", antiga);
  await arquivarUnidade(a.ator, antiga, true, ip);
}, 120_000);

// O limite de arquivos por hora não é o que se testa aqui.
beforeEach(async () => {
  await dono.query(
    "delete from auditoria where acao = 'relatorio.exportado' and organizacao_id = $1",
    [a.ator.organizacaoId],
  );
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
  await dono.end();
}, 60_000);

describe("situação de regularização por prédio", () => {
  it("uma linha por prédio em uso, cada uma com a sua situação", async () => {
    const saiu = await linhas(a.ator);
    expect(
      Object.fromEntries(
        saiu.map((l) => [l.Edificação, [l.Situação, l.Documento, l.Número]]),
      ),
    ).toEqual(ESPERADO);
    expect(saiu).toHaveLength(Object.keys(ESPERADO).length);
    const sem = saiu.find((l) => l.Edificação === "Sem");
    expect([sem?.["Processo em aberto"], sem?.Protocolo]).toEqual([
      "PSCIP (projeto): Em elaboração",
      "P-ABERTO",
    ]);
    expect(saiu.find((l) => l.Edificação === "Breve")?.["Vence em"]).toBe(
      br(hoje),
    );
  });

  // A regra é a do alerta: se ela mudar no andar, isto acusa.
  it("'Sem documento' é exatamente o alerta 'sem AVCB'", async () => {
    const doAlerta = (await prediosSemAvcb(a.ator)).map((p) => p.edificacao);
    expect(await nomes(a.ator, { situacao: "sem_documento" })).toEqual(
      doAlerta.sort(),
    );
  });

  it("'Irregulares' são os sem documento e os vencidos; dispensado não", async () => {
    expect(await nomes(a.ator, { situacao: "irregulares" })).toEqual([
      "Galpão",
      "Sem",
      "So-arquivado",
      "Vencido",
    ]);
  });

  it("as situações repartem os prédios, sem sobra nem repetição", async () => {
    const juntos: string[] = [];
    for (const situacao of SITUACOES_DO_PREDIO_NO_RELATORIO) {
      if (situacao === "irregulares") continue;
      juntos.push(...(await nomes(a.ator, { situacao })));
    }
    expect(juntos.sort()).toEqual(Object.keys(ESPERADO).sort());
  });

  it("filtra por unidade e por prédio; tipo e período não valem", async () => {
    expect(await nomes(a.ator, { unidadeId: filial })).toEqual(["Galpão"]);
    expect(await nomes(a.ator, { edificacaoId: id.Breve })).toEqual(["Breve"]);
    for (const filtros of [{ tipo: "avcb" }, { de: hoje }]) {
      await expect(
        exportarRelatorio(a.ator, "predios", filtros, ip),
      ).rejects.toThrow("Este relatório não usa esse filtro.");
    }
  });

  it("só o prédio que a pessoa vê E onde gera relatório", async () => {
    const exporta = await pessoa(a, ["relatorios.exportar"]);
    const casos = [
      // Gere um prédio só: só ele.
      [await pessoa(a, ["regularizacao.gerir", "relatorios.gerar"], id.Breve)],
      // Vê tudo, gera num: só esse.
      [
        await pessoa(a, ["regularizacao.ver"]),
        await pessoa(a, ["relatorios.gerar"], id.Breve),
      ],
      // Gera em tudo, vê um: só esse.
      [
        await pessoa(a, ["relatorios.gerar"]),
        await pessoa(a, ["regularizacao.ver"], id.Breve),
      ],
    ];
    for (const atores of casos) {
      expect(await nomes(juntar(...atores, exporta))).toEqual(["Breve"]);
    }
    const cruzado = juntar(
      await pessoa(a, ["regularizacao.ver"], id.Breve),
      await pessoa(a, ["relatorios.gerar"], id.Vencido),
      exporta,
    );
    expect(await nomes(cruzado)).toEqual([]);
    await expect(
      exportarRelatorio(
        await pessoa(a, ["relatorios.gerar", "relatorios.exportar"]),
        "predios",
        {},
        ip,
      ),
    ).rejects.toThrow("Você não tem permissão para fazer isso.");
  });

  it("outra empresa não traz nada daqui", async () => {
    const b = await empresa();
    expect(await linhas(b.ator)).toEqual([]);
    expect(await linhas(b.ator, { unidadeId: filial })).toEqual([]);
  });

  it("a folha leva a unidade, não leva o protocolo, e diz o filtro", async () => {
    const folha = await folhaDoRelatorio(
      a.ator,
      "predios",
      { situacao: "irregulares" },
      ip,
    );
    expect(folha.colunas).toEqual([
      "Unidade",
      "Edificação",
      "Situação",
      "Documento",
      "Número",
      "Vence em",
      "Processo em aberto",
    ]);
    expect(folha.linhas).toHaveLength(4);
    expect(folha.cabecalho.filtros).toEqual([
      { rotulo: "Situação", valor: "Irregulares" },
    ]);
  });
});

describe("o que a revisão pediu", () => {
  it("o nome de um prédio que a pessoa não vê não sai na folha", async () => {
    const daBreve = juntar(
      await pessoa(a, ["regularizacao.ver", "relatorios.gerar"], id.Breve),
      await pessoa(a, ["relatorios.exportar"]),
    );
    const folha = (edificacaoId: string) =>
      folhaDoRelatorio(daBreve, "predios", { edificacaoId }, ip);
    expect((await folha(id.Breve)).cabecalho.lugar).toBe("Matriz > Breve");
    const alheia = await folha(id.Vencido);
    expect([alheia.cabecalho.lugar, alheia.linhas]).toEqual([
      "Lugar não encontrado",
      [],
    ]);
  });

  it("o teto corta no CSV e na folha, e avisa", async () => {
    const r = await exportarRelatorio(a.ator, "predios", {}, ip, { teto: 1 });
    expect([r.linhas, r.total]).toEqual([1, Object.keys(ESPERADO).length]);
    expect(r.aviso).toContain("Saíram as primeiras 1 linhas de 11");
    const folha = await folhaDoRelatorio(a.ator, "predios", {}, ip, {
      teto: 1,
    });
    expect(folha.linhas).toHaveLength(1);
  });

  it("o total é o do filtro, não o de todos os prédios", async () => {
    const filtros = { situacao: "irregulares" };
    const inteiro = await exportarRelatorio(a.ator, "predios", filtros, ip);
    expect([inteiro.linhas, inteiro.total, inteiro.aviso]).toEqual([
      4,
      4,
      undefined,
    ]);
    const cortado = await exportarRelatorio(a.ator, "predios", filtros, ip, {
      teto: 1,
    });
    expect([cortado.linhas, cortado.total]).toEqual([1, 4]);
  });

  it("texto que começa como fórmula sai protegido no CSV", async () => {
    const e = await empresa();
    const sinais = ["=", "+", "-", "@"];
    for (const s of sinais) {
      const unidadeId = (await criarUnidade(e.ator, `${s}Unidade`, ip)).id;
      const p = await predio(e, `${s}Predio`, unidadeId);
      await documento(e, p, "avcb", `${s}Numero`);
      await processo(e, p, "pscip", `${s}Protocolo`);
    }
    const saiu = await linhas(e.ator);
    for (const coluna of ["Unidade", "Edificação", "Número", "Protocolo"]) {
      const nome = coluna === "Edificação" ? "Predio" : coluna;
      expect(saiu.map((l) => l[coluna]).sort(), coluna).toEqual(
        sinais.map((s) => `'${s}${nome.replace("Número", "Numero")}`).sort(),
      );
    }
  }, 120_000);
});

describe("consultas", () => {
  it("o número de idas ao banco não cresce com os prédios", async () => {
    const e = await empresa();
    const mais = async (quantos: number, desde: number) => {
      for (let i = desde; i < desde + quantos; i++) {
        const p = await predio(e, `P${i}`);
        await documento(e, p, "avcb", `N${i}`, somarDias(hoje, 700));
        await processo(e, p, "pscip", `PR${i}`);
      }
    };
    const contar = async () => {
      const espia = vi.spyOn(Client.prototype, "query");
      try {
        const r = await exportarRelatorio(e.ator, "predios", {}, ip);
        return { consultas: espia.mock.calls.length, linhas: r.linhas };
      } finally {
        espia.mockRestore();
      }
    };
    await mais(1, 0);
    const um = await contar();
    await mais(7, 1);
    const oito = await contar();
    expect([um.linhas, oito.linhas]).toEqual([1, 8]);
    expect(um.consultas).toBeGreaterThan(4);
    expect(oito.consultas).toBe(um.consultas);
  }, 120_000);
});
