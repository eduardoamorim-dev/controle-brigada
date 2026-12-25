import { describe, expect, it } from "vitest";
import { importacoes, NAO_LIDO, semComentarios } from "./imports-do-arquivo";

const alvos = (texto: string) => importacoes(texto).map((i) => i.de);

describe("tirar os comentários antes de ler", () => {
  it.each([
    ["de linha", `a; // some\nb;`, `a; \nb;`],
    ["de bloco, numa linha", `a /* some */ b`, `a   b`],
    [
      "de bloco, em várias linhas: as linhas ficam",
      `a /* x\ny\nz */ b`,
      `a  \n\n b`,
    ],
    ["de bloco sem fim", `a /* nunca fecha`, `a  `],
  ])("%s", (_nome, entrada, esperado) => {
    expect(semComentarios(entrada)).toBe(esperado);
  });

  it.each([
    ["endereço entre aspas", `const u = "http://exemplo.test/a"; b`],
    ["barras entre apóstrofos", `const u = '// não é comentário'; b`],
    ["bloco entre aspas", `const u = "/* não é */"; b`],
    ["aspas escapadas", `const u = "a\\"// ainda é texto"; b`],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    ["crase", "const u = `http://x/${a}//b`; c"],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    ["crase com crase dentro da conta", "const u = `a${f(`//x`)}b`; c"],
  ])("texto fica como está: %s", (_nome, entrada) => {
    expect(semComentarios(entrada)).toBe(entrada);
  });

  it("dentro da conta de uma crase o comentário sai, e a crase continua", () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    const entrada = "const u = `a${b /* c */}d // e`; f";
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    const esperado = "const u = `a${b  }d // e`; f";
    expect(semComentarios(entrada)).toBe(esperado);
  });

  it("objeto dentro da conta de uma crase não fecha a conta cedo", () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    const texto = "const u = `a${f({ x: 1 })}// b`; // c";
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    const esperado = "const u = `a${f({ x: 1 })}// b`; ";
    expect(semComentarios(texto)).toBe(esperado);
  });

  it("aspas dentro de comentário não abrem texto", () => {
    expect(semComentarios(`// don't\nimport x from "y";`)).toBe(
      `\nimport x from "y";`,
    );
  });
});

describe("ler os imports", () => {
  it("as formas de sempre", () => {
    expect(
      alvos(
        `import a from "um";\nimport { b } from "dois";\nexport * from "tres";\nimport "quatro";\nconst c = await import("cinco");\nconst d = require('seis');\nconst e = import(\`sete\`);`,
      ).sort(),
    ).toEqual(["cinco", "dois", "quatro", "seis", "sete", "tres", "um"]);
  });

  it("só de tipo não conta", () => {
    expect(
      alvos(
        `import type { A } from "um";\nimport { type B } from "dois";\nexport type { C } from "tres";`,
      ),
    ).toEqual([]);
  });

  it.each([
    ["linha com apóstrofo", `import {\n  a, // don't\n} from "x";`],
    ["bloco com aspas", `import {\n  a, /* "y" */\n} from "x";`],
    ["linha com ponto e vírgula", `import {\n  a, // b; c\n} from "x";`],
    ["bloco antes do nome", `import /* z */ a from "x";`],
    [
      "dinâmico com bloco antes do texto",
      `import(/* webpackChunkName: "y" */ "x")`,
    ],
    ["dinâmico com linha antes do texto", `import(\n  // y\n  "x",\n)`],
    ["require com bloco", `require(/* y */ "x")`],
  ])("comentário no meio não esconde: %s", (_nome, texto) => {
    expect(alvos(texto)).toEqual(["x"]);
  });

  it.each([
    ["variável", `import(n)`],
    ["require de variável", `require(n)`],
    ["soma", `import("a" + b)`],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
    ["crase com conta", "import(`a/${b}`)"],
    ["chamada", `import(caminho())`],
    ["vazio", `import()`],
  ])("o que não é texto simples vem como NAO_LIDO: %s", (_nome, texto) => {
    expect(alvos(texto)).toEqual([NAO_LIDO]);
  });

  it("import comentado não existe", () => {
    expect(
      alvos(
        `// import a from "x";\n/* import("y"); require(z); */\nconst b = 1;`,
      ),
    ).toEqual([]);
  });

  it("os nomes trazidos continuam certos com comentário no meio", () => {
    expect(
      importacoes(
        `import {\n  a, // um\n  type B, /* dois */\n  c as d,\n} from "x";`,
      ),
    ).toEqual([{ de: "x", nomes: ["a", "c"] }]);
  });
});
