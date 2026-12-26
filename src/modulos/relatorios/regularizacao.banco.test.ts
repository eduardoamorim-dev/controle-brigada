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
import { listarDocumentos } from "@/modulos/regularizacao/consulta";
import * as exigencias from "@/modulos/regularizacao/exigencias";
import * as docs from "@/modulos/regularizacao/operacoes";
import * as processos from "@/modulos/regularizacao/processos";
import { avisaAte, SITUACOES } from "@/modulos/regularizacao/regras";
import * as vistorias from "@/modulos/regularizacao/vistorias";
import { exportarRelatorio, folhaDoRelatorio } from "./consulta";
import {
  DA_SITUACAO_DO_DOCUMENTO,
  type FiltrosDoRelatorio,
  type Relatorio,
} from "./tipos";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();
const DOS_TRES = ["documentos", "processos", "exigencias"] as const;
const SEM_PERMISSAO = "Você não tem permissão para fazer isso.";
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

/** Matriz com Sede e Anexo. */
async function empresa() {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Regularização",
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
  return {
    ator,
    unidadeId: matriz.id,
    sede: await predio("Sede"),
    anexo: await predio("Anexo"),
  };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com um cargo próprio, num prédio ou na empresa inteira. */
async function pessoa(e: Empresa, permissoes: string[], predio?: string) {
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
      unidadeId: predio ? e.unidadeId : null,
      edificacaoId: predio ?? null,
    });
  });
  return atorDe(usuarioId);
}

const juntar = (...atores: Ator[]) => ({
  ...atores[0],
  concessoes: atores.flatMap((a) => a.concessoes),
});

const documento = (
  e: Empresa,
  edificacaoId: string,
  tipo: string,
  numero: string,
  mais: {
    venceEm?: string;
    observacao?: string;
    substituiId?: string;
    substituiVersao?: number;
  } = {},
) =>
  docs.registrarDocumento(
    e.ator,
    { chave: randomUUID(), edificacaoId, tipo, numero, ...mais },
    ip,
  );

const processo = async (
  e: Empresa,
  edificacaoId: string,
  tipo: string,
  protocolo: string,
  protocoladoEm?: string,
) =>
  (
    await processos.abrirProcesso(
      e.ator,
      {
        chave: randomUUID(),
        edificacaoId,
        tipo,
        protocolo,
        protocoladoEm,
      },
      ip,
    )
  ).id;

const exigir = async (
  e: Empresa,
  processoId: string,
  texto: string,
  prazo?: string,
) =>
  (
    await exigencias.registrarExigencia(
      e.ator,
      { chave: randomUUID(), processoId, texto, prazo },
      ip,
    )
  ).id;

const vistoriar = async (
  e: Empresa,
  processoId: string,
  data: string,
  tipo: string,
  resultado?: string,
) =>
  (
    await vistorias.marcarVistoria(
      e.ator,
      {
        chave: randomUUID(),
        processoId,
        data,
        tipo,
        resultado,
        observacao: "observação da vistoria",
      },
      ip,
    )
  ).id;

/** As linhas do CSV, sem o cabeçalho, já em células. */
async function linhas(
  ator: Ator,
  qual: Relatorio,
  filtros: FiltrosDoRelatorio = {},
) {
  const r = await exportarRelatorio(ator, qual, filtros, ip);
  const [cabecalho, ...resto] = r.conteudo
    .slice(1)
    .split("\r\n")
    .filter(Boolean)
    // Célula a célula, pelas aspas: um texto pode ter `";"` dentro.
    .map((l) =>
      [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
        m[1].replaceAll('""', '"'),
      ),
    );
  return resto.map((celulas) =>
    Object.fromEntries(cabecalho.map((nome, i) => [nome, celulas[i]])),
  );
}

const recusa = async (f: () => Promise<unknown>) => {
  try {
    await f();
  } catch (erro) {
    return (erro as Error).message;
  }
  return "não recusou";
};

let a: Empresa;
const LAUDO_NO_LIMITE = avisaAte("laudo", hoje);

beforeAll(async () => {
  dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
  a = await empresa();

  // Um documento em cada situação, e nos dois lados de cada limite.
  await documento(a, a.sede, "avcb", "VENCIDO", {
    venceEm: somarDias(hoje, -1),
    observacao: "@observação",
  });
  await documento(a, a.sede, "laudo", "VENCE-HOJE", { venceEm: hoje });
  await documento(a, a.sede, "laudo", "NO-LIMITE", {
    venceEm: LAUDO_NO_LIMITE,
  });
  await documento(a, a.sede, "laudo", "DEPOIS-DO-LIMITE", {
    venceEm: somarDias(LAUDO_NO_LIMITE, 1),
  });
  await documento(a, a.sede, "art", "SEM-VENCIMENTO");
  const { id: velho } = await documento(a, a.sede, "pscip", "VELHO");
  await documento(a, a.sede, "pscip", "NOVO", {
    substituiId: velho,
    substituiVersao: 1,
  });
  const { id: fora } = await documento(a, a.sede, "outro", "ARQUIVADO");
  await docs.arquivarDocumento(a.ator, fora, { versao: 1 }, ip);
  // Substituído e DEPOIS arquivado: vale o arquivamento, e só ele.
  const { id: antigo } = await documento(a, a.sede, "art", "SUBST-ARQUIVADO");
  await documento(a, a.sede, "art", "NOVA-ART", {
    substituiId: antigo,
    substituiVersao: 1,
  });
  const trocado = (
    await listarDocumentos(a.ator, { situacao: "substituido" })
  ).itens.find((d) => d.id === antigo);
  await docs.arquivarDocumento(
    a.ator,
    antigo,
    { versao: trocado?.versao ?? 0 },
    ip,
  );
  await documento(a, a.anexo, "clcb", "DO-ANEXO", {
    venceEm: somarDias(hoje, 700),
  });

  const naSede = await processo(
    a,
    a.sede,
    "pscip",
    "P-SEDE",
    somarDias(hoje, -30),
  );
  await exigir(a, naSede, '=HYPERLINK("x";"y")', somarDias(hoje, -1));
  await exigir(a, naSede, "Sem prazo marcado");
  await exigir(a, naSede, "Vence hoje", hoje);
  const feita = await exigir(a, naSede, "Já cumprida", somarDias(hoje, -5));
  await exigencias.cumprirExigencia(
    a.ator,
    feita,
    { versao: 1, cumprida: true },
    ip,
  );
  const sumida = await exigir(a, naSede, "Exigência arquivada", hoje);
  await exigencias.arquivarExigencia(a.ator, sumida, { versao: 1 }, ip);

  await vistoriar(a, naSede, somarDias(hoje, -20), "interna", "aprovada");
  await vistoriar(
    a,
    naSede,
    somarDias(hoje, -10),
    "bombeiros",
    "com_exigencia",
  );
  await vistoriar(a, naSede, somarDias(hoje, -2), "retorno");
  await vistoriar(a, naSede, somarDias(hoje, 9), "interna");
  const apagada = await vistoriar(a, naSede, somarDias(hoje, -40), "interna");
  await vistorias.arquivarVistoria(a.ator, apagada, { versao: 1 }, ip);

  const noAnexo = await processo(a, a.anexo, "avcb", "P-ANEXO");
  await exigir(a, noAnexo, "Coisa do Anexo", somarDias(hoje, 3));

  // Um processo arquivado, com exigência aberta: nem ele nem ela saem.
  const morto = await processo(
    a,
    a.anexo,
    "pscip",
    "P-ARQUIVADO",
    somarDias(hoje, -30),
  );
  await exigir(a, morto, "Do processo arquivado", somarDias(hoje, -1));
  await processos.arquivarProcesso(a.ator, morto, { versao: 1 }, ip);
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

describe("relatório de documentos", () => {
  const numeros = async (ator: Ator, filtros: FiltrosDoRelatorio = {}) =>
    (await linhas(ator, "documentos", filtros)).map((l) => l.Número).sort();

  // O corte por situação é CÓPIA do do módulo da regularização: se o de lá
  // mudar, a comparação com a lista da tela falha.
  it("cada situação traz o mesmo que a lista da tela, com o rótulo dela", async () => {
    for (const situacao of ["", ...SITUACOES]) {
      const naTela = await listarDocumentos(a.ator, { situacao });
      const saiu = await linhas(
        a.ator,
        "documentos",
        situacao ? { situacao } : {},
      );
      expect(naTela.itens.length, situacao).toBeGreaterThan(0);
      expect(saiu.map((l) => l.Número).sort(), situacao).toEqual(
        naTela.itens.map((d) => d.numero).sort(),
      );
      for (const l of saiu) {
        const item = naTela.itens.find((d) => d.numero === l.Número);
        expect(l.Situação, l.Número).toBe(
          item && DA_SITUACAO_DO_DOCUMENTO[item.situacao],
        );
      }
    }
  });

  it("o substituído que foi arquivado é só arquivado", async () => {
    expect(await numeros(a.ator, { situacao: "substituido" })).toEqual([
      "VELHO",
    ]);
    expect(await numeros(a.ator, { situacao: "arquivado" })).toContain(
      "SUBST-ARQUIVADO",
    );
  });

  it("os dois lados de cada limite", async () => {
    expect(await numeros(a.ator, { situacao: "breve" })).toEqual(
      expect.arrayContaining(["NO-LIMITE", "VENCE-HOJE"]),
    );
    expect(await numeros(a.ator, { situacao: "em_dia" })).toContain(
      "DEPOIS-DO-LIMITE",
    );
    expect(await numeros(a.ator, { situacao: "vencido" })).toEqual(["VENCIDO"]);
  });

  it("tipo, período (quem não vence fica de fora) e substituição", async () => {
    expect(await numeros(a.ator, { tipo: "avcb" })).toEqual(["VENCIDO"]);
    expect(await numeros(a.ator, { de: hoje, ate: hoje })).toEqual([
      "VENCE-HOJE",
    ]);
    const [velho] = await linhas(a.ator, "documentos", {
      situacao: "substituido",
    });
    expect(velho["Substituído por"]).toContain("NOVO");
  });

  it("a observação que parece fórmula sai como texto", async () => {
    const vencido = (await linhas(a.ator, "documentos", { tipo: "avcb" }))[0];
    expect(vencido.Observação).toBe("'@observação");
  });
});

describe("relatório de processos", () => {
  it("conta as exigências e escolhe a próxima e a última vistoria", async () => {
    const [anexo, sede] = await linhas(a.ator, "processos");
    expect(sede).toMatchObject({
      Edificação: "Sede",
      Protocolo: "P-SEDE",
      "Protocolado em": br(somarDias(hoje, -30)),
      "Exigências abertas": "3",
      "Exigências vencidas": "1",
      "Próxima vistoria": br(somarDias(hoje, -2)),
      "Tipo da vistoria": "Retorno",
      "Sem resposta": "Sim",
      "Última vistoria": br(somarDias(hoje, -10)),
      Resultado: "Com exigência",
    });
    expect(anexo).toMatchObject({
      "Exigências abertas": "1",
      "Exigências vencidas": "0",
      "Próxima vistoria": "",
      "Sem resposta": "",
      "Última vistoria": "",
    });
    // A observação da vistoria não sai.
    expect(JSON.stringify([sede, anexo])).not.toContain("observação da");
  });

  it("processo arquivado não sai, nem a exigência dele", async () => {
    const protocolos = (await linhas(a.ator, "processos")).map(
      (l) => l.Protocolo,
    );
    expect(protocolos).toEqual(["P-ANEXO", "P-SEDE"]);
    const textos = (await linhas(a.ator, "exigencias")).map((l) => l.Exigência);
    expect(textos).toContain("Coisa do Anexo");
    expect(textos).not.toContain("Do processo arquivado");
  });

  it("filtra por tipo, situação e protocolo", async () => {
    const protocolos = async (f: FiltrosDoRelatorio) =>
      (await linhas(a.ator, "processos", f)).map((l) => l.Protocolo);
    expect(await protocolos({ tipo: "avcb" })).toEqual(["P-ANEXO"]);
    expect(await protocolos({ situacao: "concluido" })).toEqual([]);
    // Sem data de protocolo fica de fora quando há período.
    expect(await protocolos({ ate: hoje })).toEqual(["P-SEDE"]);
  });
});

describe("relatório de exigências", () => {
  const textos = async (f: FiltrosDoRelatorio = {}) =>
    (await linhas(a.ator, "exigencias", f)).map((l) => l.Exigência).sort();
  const FORMULA = `'=HYPERLINK("x";"y")`;

  it("o texto livre que parece fórmula sai como texto", async () => {
    expect(await textos()).toContain(FORMULA);
  });

  it("abertas levam as vencidas; arquivada não sai", async () => {
    expect(await textos({ situacao: "aberta" })).toEqual(
      [FORMULA, "Coisa do Anexo", "Sem prazo marcado", "Vence hoje"].sort(),
    );
    expect(await textos({ situacao: "vencida" })).toEqual([FORMULA]);
    expect(await textos({ situacao: "cumprida" })).toEqual(["Já cumprida"]);
    expect(await textos()).not.toContain("Exigência arquivada");
    const rotulos = Object.fromEntries(
      (await linhas(a.ator, "exigencias")).map((l) => [
        l.Exigência,
        l.Situação,
      ]),
    );
    expect(rotulos).toMatchObject({
      [FORMULA]: "Vencida",
      "Vence hoje": "Aberta",
      "Sem prazo marcado": "Aberta",
      "Já cumprida": "Cumprida",
    });
  });

  it("filtra pelo prazo (sem prazo fica de fora) e pelo tipo do processo", async () => {
    expect(await textos({ de: hoje, ate: hoje })).toEqual(["Vence hoje"]);
    expect(await textos({ de: hoje })).toEqual([
      "Coisa do Anexo",
      "Vence hoje",
    ]);
    expect(await textos({ tipo: "avcb" })).toEqual(["Coisa do Anexo"]);
  });

  it("não tem folha", async () => {
    expect(
      await recusa(() => folhaDoRelatorio(a.ator, "exigencias", {}, ip)),
    ).toBe("Este relatório ainda não tem folha de impressão.");
  });
});

describe("teto e folha", () => {
  it("o teto corta, avisa, e a linha que fica leva os números dela", async () => {
    for (const qual of DOS_TRES) {
      const r = await exportarRelatorio(a.ator, qual, {}, ip, { teto: 1 });
      expect(r.linhas, qual).toBe(1);
      expect(r.total, qual).toBeGreaterThan(1);
      expect(r.aviso, qual).toContain("Saíram as primeiras 1 linhas");
    }
    const r = await exportarRelatorio(a.ator, "processos", {}, ip, { teto: 1 });
    // A primeira é a do Anexo: uma exigência aberta e nenhuma vistoria.
    expect(r.conteudo).toContain('"P-ANEXO"');
    expect(r.conteudo).toContain('"Em elaboração";"1";"0";"";"";""');
  });

  it("a folha de documentos e de processos, com os filtros em palavras", async () => {
    const daSede = juntar(
      await pessoa(a, ["regularizacao.ver", "relatorios.gerar"], a.sede),
      await pessoa(a, ["relatorios.exportar"]),
    );
    const casos = [
      [
        "documentos",
        { tipo: "avcb", situacao: "vencido", ate: hoje },
        ["Período (vencimento)", "Tipo de documento", "Situação"],
        ["AVCB", "Vencido"],
      ],
      [
        "processos",
        { tipo: "pscip", situacao: "em_elaboracao" },
        ["Período (protocolo)", "Tipo de processo", "Situação"],
        ["PSCIP (projeto)", "Em elaboração"],
      ],
    ] as const;
    // Vistoria que já passou sem resposta: o papel diz, junto da data. No CSV
    // a data segue limpa, com a coluna "Sem resposta".
    const coluna = async (ator: Ator) => {
      const folha = await folhaDoRelatorio(
        ator,
        "processos",
        { edificacaoId: a.sede },
        ip,
      );
      return folha.linhas[0][folha.colunas.indexOf("Próxima vistoria")];
    };
    expect(await coluna(a.ator)).toBe(
      `${br(somarDias(hoje, -2))} (já passou, sem resposta)`,
    );
    for (const quem of [a.ator, daSede]) {
      for (const [qual, filtros, rotulos, valores] of casos) {
        const folha = await folhaDoRelatorio(quem, qual, filtros, ip);
        expect(folha.linhas, qual).toHaveLength(1);
        expect(folha.colunas[0]).toBe("Edificação");
        expect(folha.linhas[0][0]).toBe("Sede");
        expect(folha.cabecalho.filtros.map((f) => f.rotulo)).toEqual(rotulos);
        expect(folha.cabecalho.filtros.slice(1).map((f) => f.valor)).toEqual(
          valores,
        );
      }
    }
    // O nome do lugar sai para quem o alcança; o outro, não.
    for (const qual of ["documentos", "processos"] as const) {
      const dela = await folhaDoRelatorio(
        daSede,
        qual,
        { edificacaoId: a.sede },
        ip,
      );
      expect(dela.cabecalho.lugar).toBe("Matriz > Sede");
      const alheia = await folhaDoRelatorio(
        daSede,
        qual,
        { edificacaoId: a.anexo },
        ip,
      );
      expect([alheia.cabecalho.lugar, alheia.linhas]).toEqual([
        "Lugar não encontrado",
        [],
      ]);
    }
  });
});

describe("duas unidades e o documento que saiu do processo", () => {
  let e: Empresa;
  let filial: string;
  let galpao: string;

  beforeAll(async () => {
    e = await empresa();
    filial = (await criarUnidade(e.ator, "Filial", ip)).id;
    galpao = (
      await criarEdificacao(
        e.ator,
        { unidadeId: filial, nome: "Galpão", pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
    for (const [predio, nome] of [
      [e.sede, "MATRIZ"],
      [galpao, "FILIAL"],
    ]) {
      await documento(e, predio, "laudo", `LAUDO-${nome}`);
      const id = await processo(e, predio, "pscip", `P-${nome}`);
      await exigir(e, id, `Exigência da ${nome}`);
    }
    await vistoriar(
      e,
      await processo(e, galpao, "clcb", "P-FUTURA"),
      somarDias(hoje, 5),
      "interna",
    );

    // Processo concluído com um documento arquivado e outro no lugar.
    const concluido = await processo(e, e.sede, "avcb", "P-CONCLUIDO");
    await processos.atualizarProcesso(
      e.ator,
      concluido,
      { versao: 1, situacao: "concluido", protocolo: "P-CONCLUIDO" },
      ip,
    );
    const doProcesso = (numero: string) =>
      docs.registrarDocumento(
        e.ator,
        {
          chave: randomUUID(),
          edificacaoId: e.sede,
          tipo: "avcb",
          numero,
          processoId: concluido,
        },
        ip,
      );
    const { id: errado } = await doProcesso("ERRADO");
    await docs.arquivarDocumento(e.ator, errado, { versao: 1 }, ip);
    await doProcesso("CERTO");
  }, 120_000);

  it("o filtro por unidade traz só a unidade pedida, nos três", async () => {
    for (const qual of DOS_TRES) {
      const unidades = async (filtros: FiltrosDoRelatorio) =>
        new Set((await linhas(e.ator, qual, filtros)).map((l) => l.Unidade));
      expect(await unidades({}), qual).toEqual(new Set(["Matriz", "Filial"]));
      expect(await unidades({ unidadeId: filial }), qual).toEqual(
        new Set(["Filial"]),
      );
    }
    // Unidade de uma com prédio da outra: nada.
    expect(
      await linhas(e.ator, "documentos", {
        unidadeId: filial,
        edificacaoId: e.sede,
      }),
    ).toEqual([]);
  });

  it("'Documento gerado' é só o não arquivado: o processo sai em uma linha", async () => {
    const dele = (await linhas(e.ator, "processos")).filter(
      (l) => l.Protocolo === "P-CONCLUIDO",
    );
    expect(dele).toHaveLength(1);
    expect(dele[0]["Documento gerado"]).toContain("CERTO");
  });

  it("vistoria que ainda vem não leva aviso no papel", async () => {
    const folha = await folhaDoRelatorio(
      e.ator,
      "processos",
      { tipo: "clcb" },
      ip,
    );
    expect(folha.linhas[0][folha.colunas.indexOf("Próxima vistoria")]).toBe(
      br(somarDias(hoje, 5)),
    );
  });
});

describe("quem tira", () => {
  const TIRA = ["relatorios.exportar"];

  it("quem gere um prédio só tira só o dele", async () => {
    const daSede = juntar(
      await pessoa(a, ["regularizacao.gerir", "relatorios.gerar"], a.sede),
      await pessoa(a, TIRA),
    );
    for (const qual of DOS_TRES) {
      const saiu = await linhas(daSede, qual);
      expect(saiu.length, qual).toBeGreaterThan(0);
      expect(new Set(saiu.map((l) => l.Edificação)), qual).toEqual(
        new Set(["Sede"]),
      );
      // Pedir o outro prédio não abre nada.
      expect(await linhas(daSede, qual, { edificacaoId: a.anexo })).toEqual([]);
    }
    const folha = await folhaDoRelatorio(daSede, "documentos", {}, ip);
    expect(JSON.stringify(folha.linhas)).not.toContain("Anexo");
  });

  it("vê num prédio e gera em outro: não sai linha nenhuma", async () => {
    const cruzado = juntar(
      await pessoa(a, ["regularizacao.ver"], a.anexo),
      await pessoa(a, ["relatorios.gerar"], a.sede),
      await pessoa(a, TIRA),
    );
    for (const qual of DOS_TRES) {
      expect(await linhas(cruzado, qual), qual).toEqual([]);
    }
  });

  it("sem ver a regularização, sem gerar ou sem exportar, recusa", async () => {
    for (const permissoes of [
      ["brigada.ver", "relatorios.gerar", "relatorios.exportar"],
      ["regularizacao.ver", "relatorios.exportar"],
      ["regularizacao.ver", "relatorios.gerar"],
    ]) {
      const ator = await pessoa(a, permissoes);
      for (const qual of DOS_TRES) {
        expect(
          await recusa(() => exportarRelatorio(ator, qual, {}, ip)),
          `${qual} ${permissoes}`,
        ).toBe(SEM_PERMISSAO);
      }
    }
  });

  it("outra empresa não traz nada daqui", async () => {
    const b = await empresa();
    for (const qual of DOS_TRES) {
      expect(await linhas(b.ator, qual), qual).toEqual([]);
      expect(
        await linhas(b.ator, qual, { edificacaoId: a.sede }),
        qual,
      ).toEqual([]);
    }
  });

  it("tipo de equipamento é recusado aqui", async () => {
    for (const qual of DOS_TRES) {
      expect(
        await recusa(() =>
          exportarRelatorio(a.ator, qual, { tipo: "extintor" }, ip),
        ),
      ).toBe("Este tipo não existe.");
    }
  });

  it("a exportação fica na auditoria, sem nada do que vai no arquivo", async () => {
    await linhas(a.ator, "exigencias", { situacao: "vencida" });
    const { rows } = await dono.query(
      "select dados from auditoria where acao = 'relatorio.exportado' and organizacao_id = $1",
      [a.ator.organizacaoId],
    );
    expect(rows.map((r) => r.dados)).toEqual([
      { relatorio: "exigencias", situacao: "vencida", linhas: 1, total: 1 },
    ]);
  });
});
