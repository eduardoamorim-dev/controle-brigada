import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importacoes, NAO_LIDO } from "../identidade/imports-do-arquivo";

// A página da ronda sem sinal (/rondas/sem-sinal) fica guardada no aparelho
// pelo service worker e abre SEM rede e SEM conferir a sessão. Por isso ela
// tem de ser igual para todo mundo: não pode ler sessão, banco nem leitura de
// módulo, e não pode chamar ação do servidor. Se pudesse, o que ficasse
// guardado seria de UMA pessoa e apareceria para a próxima que pegasse o
// aparelho.
//
// Este teste segue os imports a partir da página (e do layout da raiz, que a
// embrulha) e recusa se o caminho chegar em algo proibido. `import type` não
// conta: some na compilação e não leva código nenhum.
//
// A página PODE alcançar arquivos de src/app/(app): ela reaproveita a tela de
// inspecionar e a guarda do aparelho. O que não pode é qualquer arquivo
// alcançado chegar em sessão, banco, leitura ou ação. Decisão do coordenador
// (vale a intenção, não a pasta); quem garante a cada mudança é este teste,
// que parte de TODOS os arquivos da pasta da página. Os alcançados em
// src/app/(app) no dia em que isto foi escrito, para a revisão julgar:
//   equipamentos/textos
//   rondas/[id]/inspecionar/[equipamento]/na-tela
//   rondas/[id]/inspecionar/[equipamento]/respostas
//   rondas/limpar-vencidos
//   rondas/rascunho
//   rondas/sem-sinal/guarda
//   rondas/sem-sinal/marca-do-aparelho
//   rondas/sem-sinal/modo-sem-sinal
//   rondas/sem-sinal/registrar
//   rondas/sem-sinal/use-guardado
// e, dos módulos, só @/modulos/equipamentos/regras. A lista é retrato, não
// regra: arquivo novo alcançado entra na varredura sozinho.

type Falha = { arquivo: string; motivo: string; caminho: string[] };

/** Pacotes de fora que só existem no servidor ou que leem quem é a pessoa. */
const PACOTES_PROIBIDOS = [
  "server-only",
  "next/headers",
  "next/cache",
  "better-auth",
  "drizzle-orm",
  "pg",
];

/** Arquivos do projeto em que a página não pode chegar. */
const PROIBIDOS: [RegExp, string][] = [
  [/^@\/db(\/|$)/, "banco"],
  [/^@\/env$/, "configuração do servidor"],
  [/^@\/modulos\/identidade\/sessao$/, "sessão"],
  [/^@\/modulos\/.+\/consulta$/, "leitura de módulo"],
];

/** Arquivos que o Next monta em volta de uma página, sem ninguém importar. */
const ESPECIAIS = [
  "layout",
  "template",
  "error",
  "global-error",
  "not-found",
  "loading",
  "default",
];

/**
 * Jeitos de falar com o servidor sem importar nada. A página guardada não
 * fala com o servidor: nem para ler, nem para enviar. Para isto não há
 * segunda trava em lugar nenhum (o build não percebe): só esta regra de
 * texto, em todo arquivo do projeto que a página alcança.
 *
 * O que ela NÃO pega: a chamada escondida atrás de outro nome
 * (`const f = globalThis["fe" + "tch"]`) e a que mora dentro de um pacote.
 * Pega descuido, não má intenção: essa é da revisão.
 */
const FALA_COM_O_SERVIDOR =
  /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/;

/** `"use server"` no alto do arquivo ou dentro de uma função. */
const TEM_ACAO = /^\s*["']use server["'];?\s*$/m;

const ehPacote = (de: string) => !de.startsWith("@/") && !de.startsWith(".");

/**
 * @param raizes arquivos de partida, como "@/app/rondas/sem-sinal/page"
 * @param ler texto do arquivo ("@/..."), ou null se não existe
 */
export function conferirSemSessao(
  raizes: string[],
  ler: (arquivo: string) => string | null,
): Falha[] {
  const falhas: Falha[] = [];
  const vistos = new Set<string>();
  const fila: { arquivo: string; caminho: string[] }[] = raizes.map((r) => ({
    arquivo: r,
    caminho: [r],
  }));
  for (let item = fila.shift(); item; item = fila.shift()) {
    const { arquivo, caminho } = item;
    if (vistos.has(arquivo)) continue;
    vistos.add(arquivo);

    // `import(variavel)`, `require(conta)`: o que não se lê não se aprova.
    if (arquivo === NAO_LIDO) {
      falhas.push({
        arquivo: caminho.at(-2) ?? arquivo,
        motivo: "import que não dá para ler",
        caminho,
      });
      continue;
    }
    if (ehPacote(arquivo)) {
      const proibido = PACOTES_PROIBIDOS.find(
        (p) => arquivo === p || arquivo.startsWith(`${p}/`),
      );
      if (proibido) falhas.push({ arquivo, motivo: "só do servidor", caminho });
      continue;
    }
    const regra = PROIBIDOS.find(([forma]) => forma.test(arquivo));
    if (regra) {
      falhas.push({ arquivo, motivo: regra[1], caminho });
      continue;
    }
    // Folha de estilo, imagem e afins: não levam código.
    if (/\.(css|svg|png|jpg|webp|woff2?)$/.test(arquivo)) continue;

    const texto = ler(arquivo);
    if (texto === null) {
      // Import que o teste não soube abrir é furo na varredura, não aprovação.
      falhas.push({ arquivo, motivo: "arquivo não encontrado", caminho });
      continue;
    }
    if (TEM_ACAO.test(texto)) {
      falhas.push({ arquivo, motivo: "ação do servidor", caminho });
      continue;
    }
    // No texto CRU, com os comentários: é a única regra que não passa pelo
    // leitor de imports, e assim não depende de leitura nenhuma dar certo. O
    // preço é pequeno: num arquivo alcançado, nem comentário escreve a
    // palavra `fetch`.
    if (FALA_COM_O_SERVIDOR.test(texto)) {
      falhas.push({ arquivo, motivo: "fala com o servidor", caminho });
      continue;
    }
    // "@/x/y" → "src/x/y": é a forma que o leitor de imports espera para
    // resolver caminho relativo ("./vizinho"). SEM extensão, de propósito:
    // aqui não se sabe se o arquivo é .ts ou .tsx, e nome sem extensão faz o
    // leitor ler dos dois jeitos e acusar o arquivo em que eles discordam.
    const noDisco = arquivo.replace("@/", "src/");
    for (const { de } of importacoes(texto, noDisco)) {
      fila.push({ arquivo: de, caminho: [...caminho, de] });
    }
  }
  return falhas;
}

describe("a regra, em exemplos", () => {
  const com = (arquivos: Record<string, string>) => (arquivo: string) =>
    arquivos[arquivo] ?? null;
  const motivos = (arquivos: Record<string, string>) =>
    conferirSemSessao(["@/app/rondas/sem-sinal/page"], com(arquivos)).map(
      (f) => `${f.motivo}: ${f.arquivo}`,
    );

  it("página que só importa tela e guarda do aparelho passa", () => {
    expect(
      motivos({
        "@/app/rondas/sem-sinal/page": `import { Tela } from "./tela";\nimport "./estilo.css";\nimport { useState } from "react";`,
        "@/app/rondas/sem-sinal/tela": `"use client";\nimport { abrir } from "@/app/(app)/rondas/sem-sinal/guarda";`,
        "@/app/(app)/rondas/sem-sinal/guarda": `export const abrir = () => 1;`,
      }),
    ).toEqual([]);
  });

  it.each([
    [
      "sessão, direto",
      `import { exigirContexto } from "@/modulos/identidade/sessao";`,
      "sessão: @/modulos/identidade/sessao",
    ],
    ["banco", `import { db } from "@/db/cliente";`, "banco: @/db/cliente"],
    [
      "leitura de módulo",
      `import { rondaDoMes } from "@/modulos/rondas/consulta";`,
      "leitura de módulo: @/modulos/rondas/consulta",
    ],
    [
      "cookies do pedido",
      `import { cookies } from "next/headers";`,
      "só do servidor: next/headers",
    ],
    [
      "import dinâmico",
      `const m = await import("@/db/cliente");`,
      "banco: @/db/cliente",
    ],
    [
      "reexportação",
      `export { db } from "@/db/cliente";`,
      "banco: @/db/cliente",
    ],
  ])("recusa %s", (_nome, linha, esperado) => {
    expect(motivos({ "@/app/rondas/sem-sinal/page": linha })).toEqual([
      esperado,
    ]);
  });

  // Os quatro furos que a revisão de segurança achou na primeira versão
  // (T-113-sentinela.md), cada um plantado num arquivo que a página alcança.
  describe("os quatro furos da primeira versão", () => {
    const naGuarda = (texto: string) =>
      motivos({
        "@/app/rondas/sem-sinal/page": `import { abrir } from "@/app/(app)/rondas/sem-sinal/guarda";`,
        "@/app/(app)/rondas/sem-sinal/guarda": texto,
      });

    it.each([
      [
        "comentário de linha com apóstrofo dentro das chaves",
        `import {\n  comContexto, // don't\n} from "@/db/cliente";`,
      ],
      [
        "comentário de bloco com aspas dentro das chaves",
        `import {\n  comContexto, /* "x" */\n} from "@/db/cliente";`,
      ],
      [
        "comentário com ponto e vírgula dentro das chaves",
        `import {\n  comContexto, // a; b\n} from "@/db/cliente";`,
      ],
      [
        "import dinâmico com comentário antes do texto",
        `const m = import(/* webpackChunkName: "x" */ "@/db/cliente");`,
      ],
      [
        "import dinâmico com comentário de linha antes do texto",
        `const m = import(\n  // o banco\n  "@/db/cliente",\n);`,
      ],
    ])("1 e 2. %s", (_nome, texto) => {
      expect(naGuarda(texto)).toEqual(["banco: @/db/cliente"]);
    });

    it.each([
      [
        "import por variável",
        `const n = "@/db/cliente";\nconst m = import(n);`,
      ],
      [
        "require por variável",
        `const n = "@/db/cliente";\nconst m = require(n);`,
      ],
      [
        "crase com conta dentro",
        // biome-ignore lint/suspicious/noTemplateCurlyInString: é o texto de um arquivo de exemplo
        "const m = import(`@/db/${'cliente'}`);",
      ],
      ["texto somado", `const m = import("@/db/" + "cliente");`],
    ])("3. %s: o que não se lê é falha", (_nome, texto) => {
      expect(naGuarda(texto)).toEqual([
        "import que não dá para ler: @/app/(app)/rondas/sem-sinal/guarda",
      ]);
    });

    it.each([
      ["fetch", `await fetch("/rondas/x", { method: "POST" });`],
      ["fetch com espaço", `await fetch ("/rondas/x");`],
      ["window.fetch", `await window.fetch("/x");`],
      ["fetch guardado em outro nome", `const f = fetch;`],
      ["fetch com interrogação", `await fetch?.("/x");`],
      ["XMLHttpRequest", `const x = new XMLHttpRequest();`],
      ["sendBeacon", `navigator.sendBeacon("/x", dados);`],
      ["WebSocket", `const s = new WebSocket("wss://x");`],
      ["EventSource", `const e = new EventSource("/x");`],
    ])("4. chamada direta ao servidor: %s", (_nome, texto) => {
      expect(naGuarda(texto)).toEqual([
        "fala com o servidor: @/app/(app)/rondas/sem-sinal/guarda",
      ]);
    });

    it("nome parecido não é chamada; a palavra num comentário é", () => {
      expect(
        naGuarda(
          `const refetch = (x: number) => x;\nconst prefetchado = refetch(1);\nexport const abrir = () => prefetchado;`,
        ),
      ).toEqual([]);
      // A regra lê o texto cru, de propósito: não depende de tirar
      // comentários direito.
      expect(naGuarda(`// aqui não se usa fetch\nexport const a = 1;`)).toEqual(
        ["fala com o servidor: @/app/(app)/rondas/sem-sinal/guarda"],
      );
    });

    it("arquivo que se lê de dois jeitos (.ts e .tsx) com imports diferentes é falha: aqui não se sabe a extensão", () => {
      // Como .ts, há um import() do banco; como .tsx, ele é texto dentro de
      // uma etiqueta, e não há import nenhum. As duas leituras não dão erro.
      expect(
        naGuarda(`const x = <a>b; import("@/db/cliente") </a>/g;`),
      ).toContain(
        "import que não dá para ler: @/app/(app)/rondas/sem-sinal/guarda",
      );
    });

    it("import comentado não conta, e o de verdade na linha seguinte conta", () => {
      expect(
        naGuarda(
          `// import { db } from "@/db/cliente";\n/* import x from "@/modulos/rondas/consulta"; */\nexport const abrir = () => 1;`,
        ),
      ).toEqual([]);
      expect(
        naGuarda(
          `// só um comentário: "aspas' soltas\nimport { db } from "@/db/cliente";`,
        ),
      ).toEqual(["banco: @/db/cliente"]);
    });
  });

  it("recusa ação do servidor, mesmo três arquivos adiante", () => {
    const falhas = conferirSemSessao(
      ["@/app/rondas/sem-sinal/page"],
      com({
        "@/app/rondas/sem-sinal/page": `import { Tela } from "./tela";`,
        "@/app/rondas/sem-sinal/tela": `import { pacote } from "../../(app)/rondas/sem-sinal/pacote";`,
        "@/app/(app)/rondas/sem-sinal/pacote": `import { baixar } from "./acoes";`,
        "@/app/(app)/rondas/sem-sinal/acoes": `// comentário\n"use server";\nexport async function baixar() {}`,
      }),
    );
    expect(falhas).toEqual([
      {
        arquivo: "@/app/(app)/rondas/sem-sinal/acoes",
        motivo: "ação do servidor",
        caminho: [
          "@/app/rondas/sem-sinal/page",
          "@/app/rondas/sem-sinal/tela",
          "@/app/(app)/rondas/sem-sinal/pacote",
          "@/app/(app)/rondas/sem-sinal/acoes",
        ],
      },
    ]);
  });

  it("recusa ação declarada dentro de uma função", () => {
    expect(
      motivos({
        "@/app/rondas/sem-sinal/page": `async function salvar() {\n  "use server";\n}`,
      }),
    ).toEqual(["ação do servidor: @/app/rondas/sem-sinal/page"]);
  });

  it("recusa módulo que chega ao banco por dentro", () => {
    expect(
      motivos({
        "@/app/rondas/sem-sinal/page": `import { limite } from "@/modulos/rondas/comum";`,
        "@/modulos/rondas/comum": `import { comContexto } from "@/db/cliente";`,
      }),
    ).toEqual(["banco: @/db/cliente"]);
  });

  it("import só de tipo não conta: some na compilação", () => {
    expect(
      motivos({
        "@/app/rondas/sem-sinal/page": `import type { Ator } from "@/modulos/identidade/sessao";\nimport { type Linha } from "@/modulos/rondas/consulta";`,
      }),
    ).toEqual([]);
  });

  it("import que não se acha é falha, não aprovação", () => {
    expect(
      motivos({
        "@/app/rondas/sem-sinal/page": `import { x } from "./sumiu";`,
      }),
    ).toEqual(["arquivo não encontrado: @/app/rondas/sem-sinal/sumiu"]);
  });
});

describe("a página da ronda sem sinal não lê sessão, banco nem chama ação", () => {
  const RAIZ = process.cwd();
  const PASTA = "src/app/rondas/sem-sinal";

  function ler(arquivo: string): string | null {
    const base = join(RAIZ, arquivo.replace("@/", "src/"));
    for (const fim of [".tsx", ".ts", "/index.ts", "/index.tsx", ""]) {
      try {
        return readFileSync(base + fim, "utf8");
      } catch {
        // tenta o próximo
      }
    }
    return null;
  }

  it("a página existe (senão o teste não prova nada)", () => {
    expect(existsSync(join(RAIZ, PASTA, "page.tsx"))).toBe(true);
  });

  /**
   * Tudo o que o Next monta junto da página: os arquivos da pasta dela (a
   * página, a tela, e também erro, não-encontrada, carregando) e os arquivos
   * especiais das pastas de cima, que a embrulham.
   */
  function raizes() {
    const lista: string[] = [];
    for (const nome of readdirSync(join(RAIZ, PASTA))) {
      if (/\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome)) {
        lista.push(`@/app/rondas/sem-sinal/${nome.replace(/\.tsx?$/, "")}`);
      }
    }
    for (const pasta of ["", "rondas/"]) {
      for (const especial of ESPECIAIS) {
        if (existsSync(join(RAIZ, "src/app", `${pasta}${especial}.tsx`))) {
          lista.push(`@/app/${pasta}${especial}`);
        }
      }
    }
    return lista;
  }

  it("as raízes incluem a página, o layout da raiz e o que mais houver na pasta", () => {
    const lista = raizes();
    expect(lista).toContain("@/app/rondas/sem-sinal/page");
    expect(lista).toContain("@/app/layout");
    // Arquivo novo na pasta entra sozinho: nada ali fica sem varrer.
    const naPasta = readdirSync(join(RAIZ, PASTA)).filter(
      (n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n),
    );
    expect(
      lista.filter((r) => r.startsWith("@/app/rondas/sem-sinal/")).length,
    ).toBe(naPasta.length);
  });

  // Lê e interpreta dezenas de arquivos, e a suíte roda muitos testes ao
  // mesmo tempo: com a máquina cheia, os 5 segundos de sempre não bastam.
  const TEMPO_DA_VARREDURA = 30_000;

  it(
    "nada proibido no caminho dos imports, a partir da página e dos layouts",
    () => {
      expect(conferirSemSessao(raizes(), ler)).toEqual([]);
    },
    TEMPO_DA_VARREDURA,
  );

  it(
    "a varredura chega mesmo nos arquivos: um import proibido plantado em qualquer um deles é pego",
    () => {
      // Sem isto, "nenhuma falha" poderia ser só a varredura parando cedo. O
      // plantio é na leitura, em memória: o arquivo no disco não muda.
      const lidos: string[] = [];
      conferirSemSessao(raizes(), (arquivo) => {
        const texto = ler(arquivo);
        if (texto !== null) lidos.push(arquivo);
        return texto;
      });
      expect(lidos).toContain("@/app/rondas/sem-sinal/page");
      // A página não é uma casca vazia: ela traz a tela e o que a tela usa.
      expect(lidos.length).toBeGreaterThan(5);
      expect(lidos.some((a) => a.startsWith("@/app/(app)/rondas/"))).toBe(true);

      for (const alvo of lidos) {
        const falhas = conferirSemSessao(raizes(), (arquivo) => {
          const texto = ler(arquivo);
          return arquivo === alvo && texto !== null
            ? `${texto}\nimport { db } from "@/db/cliente";\n`
            : texto;
        });
        expect(
          falhas.map((f) => f.motivo),
          alvo,
        ).toEqual(["banco"]);
      }
    },
    TEMPO_DA_VARREDURA,
  );
});
