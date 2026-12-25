import { describe, expect, it } from "vitest";
import { ArquivoRecusado, decodificar, lerCsv } from "./csv";
import {
  BYTES_DA_PLANILHA,
  colunasDe,
  LINHAS_POR_PLANILHA,
  lerPlanilha,
  modeloDaPlanilha,
} from "./planilha";
import { TIPOS } from "./regras";

const HOJE = "2026-12-24";
const bytes = (texto: string) => new TextEncoder().encode(texto);
const ler = (texto: string, tipo: (typeof TIPOS)[number] = "extintor") =>
  lerPlanilha(tipo, bytes(texto), HOJE);
const recusa = (fn: () => unknown) => {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof ArquivoRecusado) return erro.message;
    throw erro;
  }
  return null;
};

describe("o leitor de CSV", () => {
  it("separa por ponto e vírgula ou por vírgula, conforme o cabeçalho", () => {
    expect(lerCsv("a;b,c\r\n1;2,3\r\n", 9).map((r) => r.celulas)).toEqual([
      ["a", "b,c"],
      ["1", "2,3"],
    ]);
    expect(lerCsv("a,b\n1,2\n", 9).map((r) => r.celulas)).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    // O separador entre aspas no cabeçalho não decide.
    expect(lerCsv('"a;x",b\n1,2', 9)[0].celulas).toEqual(["a;x", "b"]);
  });

  it("aceita CRLF, LF e CR, com ou sem fim de linha no fim", () => {
    for (const fim of ["\r\n", "\n", "\r"]) {
      expect(lerCsv(`a;b${fim}1;2`, 9)).toEqual(
        lerCsv(`a;b${fim}1;2${fim}`, 9),
      );
      expect(lerCsv(`a;b${fim}1;2`, 9)).toHaveLength(2);
    }
  });

  it("lê aspas: dobradas, com separador e com quebra de linha dentro", () => {
    const [, linha, depois] = lerCsv(
      'a;b\r\n"diz ""oi""; e\r\nsegue";"";2"\r\nx;y',
      9,
    );
    expect(linha.celulas).toEqual(['diz "oi"; e\r\nsegue', "", '2"']);
    // A célula de duas linhas ocupa uma linha da planilha.
    expect(linha.linha).toBe(2);
    expect(depois.linha).toBe(3);
  });

  it("pula a linha vazia sem perder a conta das linhas", () => {
    const lido = lerCsv("a;b\n\n;;\n1;2\n ; \n", 9);
    expect(lido.map((r) => r.linha)).toEqual([1, 4]);
  });

  it("recusa aspa que não fecha e texto depois da que fecha", () => {
    expect(recusa(() => lerCsv('a;b\n"1;2\n3;4', 9))).toMatch(
      /linha 2.*não fecha/,
    );
    expect(recusa(() => lerCsv('a;b\n"1"x;2', 9))).toMatch(/linha 2/);
  });

  it("para de ler quando passa do máximo", () => {
    const muitas = `a\n${"x\n".repeat(5000)}`;
    expect(lerCsv(muitas, 10)).toHaveLength(11);
  });

  it("tira a marca do Excel e recusa o que não é UTF-8", () => {
    expect(decodificar(bytes("\uFEFFCódigo"))).toBe("Código");
    // "ç" em Windows-1252.
    expect(
      recusa(() => decodificar(new Uint8Array([0x43, 0xe7, 0x61]))),
    ).toMatch(/UTF-8/);
  });
});

describe("o modelo", () => {
  it.each(TIPOS)("de %s abre no leitor e passa na conferência", (tipo) => {
    const { nome, conteudo } = modeloDaPlanilha(tipo);
    expect(nome).toMatch(/^modelo-[a-z-]+\.csv$/);
    // O que o Excel em português pede: marca de acentos, ";" e CRLF.
    expect(conteudo.startsWith("\uFEFF")).toBe(true);
    expect(conteudo).toContain(";");
    expect(conteudo.endsWith("\r\n")).toBe(true);
    // Nenhuma célula do modelo ganhou o apóstrofo da defesa de fórmula.
    expect(conteudo).not.toContain("\"'");
    const { linhas, erros } = lerPlanilha(tipo, bytes(conteudo), HOJE);
    expect(erros).toEqual([]);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].linha).toBe(2);
  });

  it("não tem dois títulos que se confundem", () => {
    for (const tipo of TIPOS) {
      const titulos = colunasDe(tipo).map((c) => c.titulo.toLowerCase());
      expect(new Set(titulos).size).toBe(titulos.length);
    }
  });
});

describe("a conferência da planilha", () => {
  it("lê as linhas com as regras do formulário", () => {
    const { linhas, erros } = ler(
      [
        "codigo;AGENTE;carga;Recarga: data;recarga: vencimento;Observação",
        'ext-1;po abc;4,5;1/2/2026;2027-02-01;"duas\nlinhas"',
        "EXT-2;CO2;6;;;",
      ].join("\r\n"),
    );
    expect(erros).toEqual([]);
    expect(linhas).toEqual([
      {
        linha: 2,
        codigo: "ext-1",
        referencia: null,
        observacao: "duas\nlinhas",
        atributos: { agente: "po_abc", carga: 4.5, montagem: "portatil" },
        prazos: [
          { tipo: "recarga", feitoEm: "2026-02-01", venceEm: "2027-02-01" },
          { tipo: "teste_hidrostatico", feitoEm: null, venceEm: null },
        ],
      },
      {
        linha: 3,
        codigo: "EXT-2",
        referencia: null,
        observacao: null,
        atributos: { agente: "co2", carga: 6, montagem: "portatil" },
        prazos: [
          { tipo: "recarga", feitoEm: null, venceEm: null },
          { tipo: "teste_hidrostatico", feitoEm: null, venceEm: null },
          { tipo: "inspecao_co2", feitoEm: null, venceEm: null },
        ],
      },
    ]);
  });

  it("aceita a opção pelo nome da tela, sem caixa nem acento", () => {
    const { linhas, erros } = ler(
      "Código;Tipo;Quantas mangueiras?;Esguicho\nH-1;PAREDE;0;nao sei\nH-2;Recalque;1;Não tem",
      "hidrante",
    );
    expect(erros).toEqual([]);
    expect(linhas.map((l) => l.atributos)).toEqual([
      { tipo: "parede", mangueiras: 0, esguicho: "nao_sei" },
      { tipo: "recalque", mangueiras: 1, esguicho: "nao_tem" },
    ]);
  });

  it("diz todos os erros, cada um com a linha e a coluna", () => {
    const { linhas, erros } = ler(
      [
        "Código;Agente;Carga;Selo;Recarga: data;Recarga: vencimento;Inspeção técnica: data",
        "EXT 1;gás;muito;;31/02/2026;;",
        ";Água;9;;01/01/27;;",
        "EXT-3;Água;9;;01/01/2030;01/01/2029;",
        "EXT-4;Água;9;;;;01/01/2026",
        "EXT-5;Água;9;ok;;;",
      ].join("\n"),
    );
    expect(linhas.map((l) => l.codigo)).toEqual(["EXT-5"]);
    expect(erros.map((e) => `${e.linha} ${e.coluna}: ${e.mensagem}`)).toEqual([
      "2 Código: Use até 30 letras sem acento, números, ponto, hífen ou barra.",
      "2 Agente: Use um destes: Água, Espuma, Pó BC, Pó ABC, CO₂, Pó classe D, Classe K, Agente limpo.",
      "2 Recarga: data: Use a data assim: 31/12/2026.",
      "2 Carga (kg ou L): Informe um número válido.",
      "3 Código: Informe um código.",
      "3 Recarga: data: Use a data assim: 31/12/2026.",
      "4 Recarga: data: Esta data ainda não chegou.",
      "5 Inspeção técnica: data: Deixe vazio: este equipamento não tem este prazo.",
    ]);
  });

  it("recusa o que a planilha leria como fórmula, e deixa o hífen", () => {
    const { linhas, erros } = ler(
      [
        "Código;Agente;Carga;Referência;Selo",
        "E-1;Água;9;=1+1;",
        "E-2;Água;9;  +55 11;",
        "E-3;Água;9;@soma;",
        "E-4;Água;9;\uFF1D1;",
        "E-5;Água;9;-fundo;-1",
      ].join("\n"),
    );
    expect(erros.map((e) => [e.linha, e.coluna])).toEqual([
      [2, "Referência"],
      [3, "Referência"],
      [4, "Referência"],
      [5, "Referência"],
    ]);
    expect(erros[0].mensagem).toMatch(/fórmula/);
    expect(linhas[0]).toMatchObject({ codigo: "E-5", referencia: "-fundo" });
  });

  it("recusa caractere invisível, de direção e de controle", () => {
    const { linhas, erros } = ler(
      [
        "Código;Agente;Carga;Referência;Observação",
        "E-1;Água;9;a\u200Bb;",
        "E-2;Água;9;a\u202Eb;",
        '"E-3";Água;9;"a\nb";',
        "E-4;Água;9;;a\u0007b",
        "E-5;Água;9;;a\u200Bb",
      ].join("\n"),
    );
    expect(linhas).toEqual([]);
    expect(erros.map((e) => [e.linha, e.coluna])).toEqual([
      [2, "Referência"],
      [3, "Referência"],
      [4, "Referência"],
      [5, "Observação"],
      [6, "Observação"],
    ]);
  });

  it("aponta o código repetido nas duas linhas, sem olhar a caixa", () => {
    const { linhas, erros } = ler(
      "Código;Agente;Carga\nE-1;Água;9\nE-2;Água;9\ne-1;Água;9\nE-1;Água;9",
    );
    expect(linhas.map((l) => l.codigo)).toEqual(["E-2"]);
    expect(erros).toEqual([
      {
        linha: 2,
        coluna: "Código",
        mensagem: "Este código se repete na linha 4.",
      },
      {
        linha: 4,
        coluna: "Código",
        mensagem: "Este código já está na linha 2.",
      },
      {
        linha: 5,
        coluna: "Código",
        mensagem: "Este código já está na linha 2.",
      },
    ]);
  });

  it("não joga fora calado o que não vale para a linha", () => {
    const { erros } = ler(
      "Código;Tipo;Quantas mangueiras?;Comprimento da mangueira (m);Ensaio da mangueira: vencimento\nH-1;Parede;0;15;01/01/2027",
      "hidrante",
    );
    expect(erros.map((e) => e.coluna)).toEqual([
      "Comprimento da mangueira (m)",
      "Ensaio da mangueira: vencimento",
    ]);
  });

  it("recusa o arquivo inteiro pelo cabeçalho, pelo tamanho e pelo vazio", () => {
    expect(recusa(() => ler(""))).toBe("O arquivo está vazio.");
    expect(recusa(() => ler("Código;Agente;Carga\n"))).toMatch(
      /só tem o cabeçalho/,
    );
    expect(
      recusa(() => ler("Código;Agente;Carga;Local\nE-1;Água;9;Sala")),
    ).toBe(
      'A coluna "Local" não é da planilha de extintores. Baixe o modelo e use os títulos dele.',
    );
    expect(
      recusa(() => ler("Código;Agente;carga;Carga (kg)\nE-1;Água;9;9")),
    ).toBe('A coluna "Carga (kg ou L)" aparece duas vezes.');
    expect(recusa(() => ler("Código;Carga\nE-1;9"))).toBe(
      'Falta a coluna "Agente". Baixe o modelo e use os títulos dele.',
    );
    expect(recusa(() => ler("Agente;Carga\nÁgua;9"))).toMatch(
      /Falta a coluna "Código"/,
    );
    expect(
      recusa(() =>
        lerPlanilha("extintor", new Uint8Array(BYTES_DA_PLANILHA + 1), HOJE),
      ),
    ).toMatch(/1 MB/);
    // O que vem no título volta sem o que não se vê, e curto.
    expect(
      recusa(() =>
        ler(`Código;Agente;Carga;x\u202E${"y".repeat(90)}\nE-1;Água;9;1`),
      ),
    ).toBe(
      `A coluna "x${"y".repeat(39)}" não é da planilha de extintores. Baixe o modelo e use os títulos dele.`,
    );
  });

  it("aceita o teto de linhas e recusa uma a mais", () => {
    const planilha = (n: number) =>
      `Código;Agente;Carga\n${Array.from({ length: n }, (_, i) => `E-${i};Água;9`).join("\n")}`;
    expect(ler(planilha(LINHAS_POR_PLANILHA)).linhas).toHaveLength(200);
    expect(recusa(() => ler(planilha(LINHAS_POR_PLANILHA + 1)))).toBe(
      "A planilha tem mais de 200 linhas. Divida em arquivos menores.",
    );
  });

  it("arquivo feito para dar trabalho responde depressa, no teto de 1 MB", () => {
    // Com folga para os acentos, que ocupam dois bytes.
    const quase = BYTES_DA_PLANILHA - 2000;
    const rapido = (nome: string, fn: () => unknown) => {
      const inicio = performance.now();
      fn();
      const ms = performance.now() - inicio;
      console.log(`[trabalho] ${nome}: ${Math.round(ms)} ms`);
      expect(ms).toBeLessThan(1500);
    };
    // Parênteses que abrem e não fecham, no título e numa célula de opção.
    rapido("título de parênteses", () =>
      expect(
        recusa(() =>
          ler(`Código;Agente;Carga;${"(".repeat(quase)}\nE-1;Água;9;`),
        ),
      ).toMatch(/não é da planilha/),
    );
    rapido("opção de parênteses", () =>
      expect(
        ler(`Código;Agente;Carga\nE-1;${"(".repeat(quase)};9`).erros,
      ).toEqual([
        {
          linha: 2,
          coluna: "Agente",
          mensagem: expect.stringMatching(/^Use um destes/),
        },
      ]),
    );
    // Curto, mas com parênteses dentro de parênteses: ainda é o agente.
    expect(ler("Código;Agente;Carga\nE-1;Água ((x) (;9").erros).toEqual([]);
    expect(
      ler("Código;Agente (o que apaga);Carga (kg)\nE-1;Água (comum);9").erros,
    ).toEqual([]);
    // 199 linhas cheias de erro e uma com centenas de milhares de células.
    const ruins = Array.from(
      { length: 199 },
      (_, i) => `E ${i};gás;muito`,
    ).join("\n");
    const sobra = "x;".repeat((quase - ruins.length) / 2);
    rapido("células a mais", () => {
      const { erros } = ler(
        `Código;Agente;Carga\n${ruins}\nE-1;Água;9;${sobra}`,
      );
      expect(erros).toHaveLength(199 * 3 + 1);
      expect(erros.at(-1)).toEqual({
        linha: 201,
        coluna: null,
        mensagem: "Há uma célula preenchida em coluna sem título.",
      });
    });
    // Quase tudo em duas células: uma de observação e uma de texto comum.
    rapido("células enormes", () => {
      const { erros } = ler(
        `Código;Agente;Carga;Observação;Referência\nE-1;Água;9;"${"a\n".repeat(quase / 4)}";${"b".repeat(quase / 2)}`,
      );
      expect(erros.map((e) => e.coluna)).toEqual(["Observação", "Referência"]);
    });
    rapido("200 linhas cheias no teto", () => {
      const cheia = "y".repeat(Math.floor(quase / 200) - 30);
      const { erros, linhas } = ler(
        `Código;Agente;Carga;Observação\n${Array.from({ length: 200 }, (_, i) => `E-${i};Água;9;${cheia}`).join("\n")}`,
      );
      expect(linhas).toHaveLength(0);
      expect(erros).toHaveLength(200);
    });
  });

  it("aceita coluna sem título no fim, desde que vazia", () => {
    expect(ler("Código;Agente;Carga;;\nE-1;Água;9;;").erros).toEqual([]);
    expect(ler("Código;Agente;Carga;;\nE-1;Água;9;;sobra").erros).toEqual([
      {
        linha: 2,
        coluna: null,
        mensagem: "Há uma célula preenchida em coluna sem título.",
      },
    ]);
    // Mais células do que o cabeçalho.
    expect(ler("Código;Agente;Carga\nE-1;Água;9;sobra").erros).toHaveLength(1);
  });
});
