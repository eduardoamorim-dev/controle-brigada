import { describe, expect, it } from "vitest";
import { importacoes, NAO_LIDO } from "./imports-do-arquivo";

const alvos = (texto: string) => importacoes(texto).map((i) => i.de);

const D = `"@/db/cliente"`;

// Os casos em que a busca no texto se enganou (T-113b-sentinela.md): o que
// parecia comentário era expressão regular ou texto de tela, e o import que
// vinha depois sumia. Quem lê agora é a árvore do TypeScript.
describe("o que a busca no texto não via", () => {
  it.each<[string, string, string[]]>([
    [
      "texto de tela com // e o import na mesma linha",
      `const a = <p>http://x</p>; const m = import(${D});`,
      ["@/db/cliente"],
    ],
    [
      "expressão regular com [/*] e import estático depois",
      `const r = /[/*]/;\nimport { db } from ${D};`,
      ["@/db/cliente"],
    ],
    [
      "expressão regular com [/*] e import dinâmico depois",
      `const r = /[/*]/;\nconst m = import(${D});`,
      ["@/db/cliente"],
    ],
    [
      "expressão regular com [/*] e import por variável depois",
      `const r = /[/*]/;\nconst m = import(n);`,
      [NAO_LIDO],
    ],
    [
      "texto de tela com /* e import depois",
      `const a = <p>use /* para comentar</p>;\nimport { db } from ${D};`,
      ["@/db/cliente"],
    ],
    [
      "tirar as barras do fim de um endereço, e import depois",
      `const u = x.replace(/\\/*$/, "");\nimport { db } from ${D};`,
      ["@/db/cliente"],
    ],
    ["import sem espaço nenhum", `import{db}from${D}`, ["@/db/cliente"]],
    [
      "comentário com apóstrofo dentro das chaves",
      `import {\n  db, // don't\n} from ${D};`,
      ["@/db/cliente"],
    ],
    [
      "os dois juntos: expressão regular e comentário com apóstrofo",
      `const r = /[/*]/;\nimport {\n  db, // don't\n} from ${D};`,
      ["@/db/cliente"],
    ],
    [
      "import comentado não existe",
      `// import { db } from ${D};\n/* import(${D}) */\nconst a = 1;`,
      [],
    ],
    [
      "crase sozinha numa expressão regular",
      `const r = /\`/;\nimport { db } from ${D};`,
      ["@/db/cliente"],
    ],
    [
      "só de tipo não conta",
      `import type { T } from ${D};\nimport { type U } from ${D};`,
      [],
    ],
    ["texto com escape é lido", `import("@/db/\\x63liente")`, ["@/db/cliente"]],
    ["module.require", `module.require(${D})`, ["@/db/cliente"]],
    ["import.meta não é import", `const u = import.meta.url;`, []],
    [
      "arquivo que o TypeScript não lê inteiro: o que achou, mais um não lido",
      `const a = (;\nimport { db } from ${D};`,
      ["@/db/cliente", NAO_LIDO],
    ],
  ])("%s", (_nome, texto, esperado) => {
    expect(alvos(texto).sort()).toEqual([...esperado].sort());
  });

  it("com os de tipo, quando pedido", () => {
    const comTipos = (texto: string) =>
      importacoes(texto, "", { comTipos: true }).map((i) => i.de);
    expect(comTipos(`import type { T } from ${D};`)).toEqual(["@/db/cliente"]);
    expect(comTipos(`import { type U } from ${D};`)).toEqual(["@/db/cliente"]);
    expect(comTipos(`export type { V } from ${D};`)).toEqual(["@/db/cliente"]);
    expect(comTipos(`type W = typeof import(${D});`)).toEqual(["@/db/cliente"]);
  });

  it("tela lida com nome de .ts (quem chama nem sempre sabe a extensão)", () => {
    const texto = `import { db } from ${D};\nexport const A = () => <p>oi</p>;`;
    expect(importacoes(texto, "src/x/y.ts").map((i) => i.de)).toEqual([
      "@/db/cliente",
    ]);
  });

  it("em arquivo .ts, <T>valor é troca de tipo e não tela", () => {
    const texto = `const a = <number>b;\nimport { db } from ${D};`;
    expect(importacoes(texto, "src/x/y.ts").map((i) => i.de)).toEqual([
      "@/db/cliente",
    ]);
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
