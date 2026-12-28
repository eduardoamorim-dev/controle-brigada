import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importacoes, NAO_LIDO } from "./imports-do-arquivo";

// Regra do CLAUDE.md: toda página da área logada obtém a sessão ANTES de
// qualquer leitura do banco. O Next roda cada página uma segunda vez, numa
// pré-renderização que ninguém vê; ela para na leitura da sessão (`await io()`
// em sessao.ts). O que for ao banco antes disso roda dobrado e grava duas
// vezes.
//
// Este teste não enxerga a ORDEM das chamadas. Ele segura o que dá para ver
// nos imports: tela nenhuma fala direto com o banco, e arquivo da área logada
// que importa uma leitura também importa a sessão. As exceções ficam em duas
// listas fechadas, cada uma com o motivo: entrar nelas é decisão de revisão.

/** Ajudantes que não leem a sessão porque RECEBEM o ator de quem já leu. */
const RECEBEM_O_ATOR: Record<string, string> = {
  "src/app/(app)/itens-do-menu.ts":
    "gruposDoMenu(ator, ...): o layout lê a sessão e passa o ator",
  "src/app/(app)/rondas/_planejar/lugares.ts":
    "lugaresParaPlanejar(ator): a página lê a sessão e passa o ator",
};

/**
 * Leituras sem ator: a própria função obtém a sessão antes de ir ao banco.
 * "módulo#função". Função nova aqui: conferir que a PRIMEIRA coisa que ela
 * faz é exigirUsuario/exigirContexto/obterSessao.
 */
const LEEM_A_SESSAO_SOZINHAS: Record<string, string> = {
  "@/modulos/identidade/perfil#meuPerfil":
    "começa por exigirUsuario(); o perfil é da pessoa, não da empresa",
};

const SESSAO = "@/modulos/identidade/sessao";

type Falha = { arquivo: string; regra: "banco" | "sessao"; detalhe: string };

const primeiraLinha = (texto: string) =>
  texto.replace(/^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "").slice(0, 14);

/**
 * @param arquivos caminho ("src/app/...") → texto, de tudo em src/app
 * @param modulo lê o texto de um módulo ("@/modulos/x/y"), ou null
 */
export function conferir(
  arquivos: Map<string, string>,
  modulo: (de: string) => string | null,
): Falha[] {
  const falhas: Falha[] = [];
  for (const [arquivo, texto] of arquivos) {
    const todas = importacoes(texto, arquivo);
    // (a) Tela não fala com o banco: só os módulos falam, dentro de
    // comContexto. Vale para src/app inteiro, e também para import de tipo.
    // O tipo conta aqui: procura-se o nome do banco em qualquer forma de
    // trazer (com `type` também), por alias ou por caminho relativo.
    const trazidos = importacoes(texto, arquivo, { comTipos: true }).map(
      (i) => i.de,
    );
    if (trazidos.some((de) => de === "@/db" || de.startsWith("@/db/"))) {
      falhas.push({ arquivo, regra: "banco", detalhe: "importa @/db" });
    }
    // `import(variavel)`, ou arquivo que o TypeScript não leu inteiro: não dá
    // para saber o que traz, e pode ser o banco.
    if (todas.some((i) => i.de === NAO_LIDO)) {
      falhas.push({
        arquivo,
        regra: "banco",
        detalhe: "import() ou require() que não dá para ler pelo texto",
      });
    }
    if (!arquivo.startsWith("src/app/(app)/")) continue;
    // No navegador não há leitura: o que o componente de cliente importa de
    // um módulo é ação ou conta pura.
    if (primeiraLinha(texto).includes("use client")) continue;
    if (todas.some((i) => i.de === SESSAO)) continue;
    if (arquivo in RECEBEM_O_ATOR) continue;
    for (const { de, nomes } of todas) {
      if (!de.startsWith("@/modulos/")) continue;
      const fonte = modulo(de);
      if (fonte === null) continue;
      // Ação de servidor não roda na montagem da página, e lê a sessão.
      if (primeiraLinha(fonte).includes("use server")) continue;
      // (b) Leitura: o módulo se chama consulta ou fala com o banco.
      const le =
        de.endsWith("/consulta") || /["']@\/db\/cliente["']/.test(fonte);
      if (!le) continue;
      const soltas = nomes.filter(
        (n) => !(`${de}#${n}` in LEEM_A_SESSAO_SOZINHAS),
      );
      if (soltas.length > 0) {
        falhas.push({
          arquivo,
          regra: "sessao",
          detalhe: `importa ${soltas.join(", ")} de ${de} sem importar a sessão`,
        });
      }
    }
  }
  return falhas;
}

const RAIZ = process.cwd();

function varrer(pasta: string, achados = new Map<string, string>()) {
  for (const nome of readdirSync(join(RAIZ, pasta))) {
    const caminho = `${pasta}/${nome}`;
    if (statSync(join(RAIZ, caminho)).isDirectory()) varrer(caminho, achados);
    else if (/\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome)) {
      achados.set(caminho, readFileSync(join(RAIZ, caminho), "utf8"));
    }
  }
  return achados;
}

function lerModulo(de: string): string | null {
  const base = join(RAIZ, de.replace("@/", "src/"));
  for (const fim of [".ts", ".tsx", "/index.ts"]) {
    try {
      return readFileSync(base + fim, "utf8");
    } catch {
      // tenta o próximo
    }
  }
  return null;
}

describe("as telas leem a sessão antes do banco", () => {
  const arquivos = varrer("src/app");

  it("achou as telas (senão o teste não prova nada)", () => {
    expect(arquivos.size).toBeGreaterThan(100);
    expect(
      [...arquivos.keys()].filter((a) => a.startsWith("src/app/(app)/")).length,
    ).toBeGreaterThan(60);
  });

  // O único caso demorado: o TypeScript lê todos os arquivos de src/app. Leva
  // cerca de 1 s sozinho e passa de 3 s com a máquina ocupada, perto demais do
  // limite de 5 s do vitest. A folga é só de tempo: o que se confere não muda.
  it(
    "nenhuma tela importa o banco, e toda leitura da área logada vem com a sessão",
    {
      timeout: 30_000,
    },
    () => {
      expect(conferir(arquivos, lerModulo)).toEqual([]);
    },
  );

  it("as listas de exceção não guardam nome que não existe mais", () => {
    for (const arquivo of Object.keys(RECEBEM_O_ATOR)) {
      expect(arquivos.has(arquivo), arquivo).toBe(true);
    }
    for (const chave of Object.keys(LEEM_A_SESSAO_SOZINHAS)) {
      const [de, nome] = chave.split("#");
      expect(lerModulo(de)?.includes(nome), chave).toBe(true);
    }
  });

  describe("o que a conferência pega", () => {
    const consulta = 'import { comContexto } from "@/db/cliente";';
    const fontes: Record<string, string> = {
      "@/modulos/x/consulta": consulta,
      "@/modulos/x/servico": consulta,
      "@/modulos/x/regras": "export const A = 1;",
      "@/modulos/x/acoes": `"use server";\n${consulta}`,
    };
    const rodar = (arquivo: string, texto: string) =>
      conferir(new Map([[arquivo, texto]]), (de) => fontes[de] ?? null).map(
        (f) => f.regra,
      );
    const PAGINA = "src/app/(app)/nova/page.tsx";

    it("tela que importa o banco, em qualquer lugar de src/app", () => {
      expect(
        rodar("src/app/entrar/page.tsx", 'import { db } from "@/db/cliente";'),
      ).toEqual(["banco"]);
      expect(
        rodar(PAGINA, 'import type { Transacao } from "@/db/cliente";'),
      ).toEqual(["banco"]);
      expect(rodar(PAGINA, 'const m = await import("@/db/schema");')).toEqual([
        "banco",
      ]);
    });

    it("comentário no meio do import não esconde o import", () => {
      // Os furos que a revisão de segurança achou no leitor (T-113b).
      for (const texto of [
        `import {\n  db, // don't\n} from "@/db/cliente";`,
        `import {\n  db, /* "x" */\n} from "@/db/cliente";`,
        `const m = await import(/* webpackChunkName: "x" */ "@/db/cliente");`,
        `const m = await import(\n  // o banco\n  "@/db/cliente",\n);`,
      ]) {
        expect(rodar("src/app/entrar/page.tsx", texto), texto).toEqual([
          "banco",
        ]);
      }
      // E a leitura sem sessão, com comentário dentro das chaves.
      expect(
        rodar(
          PAGINA,
          `import {\n  listar, // don't\n} from "@/modulos/x/consulta";`,
        ),
      ).toEqual(["sessao"]);
    });

    it("import que não dá para ler pelo texto é falha, não aprovação", () => {
      for (const texto of [
        `const n = "@/db/cliente";\nconst m = await import(n);`,
        `const m = require(caminho);`,
        `const m = await import("./" + nome);`,
      ]) {
        expect(rodar("src/app/entrar/page.tsx", texto), texto).toEqual([
          "banco",
        ]);
      }
    });

    it("import comentado não conta", () => {
      expect(
        rodar(
          "src/app/entrar/page.tsx",
          `// import { db } from "@/db/cliente";\n/* const m = import(n); */\nexport const A = 1;`,
        ),
      ).toEqual([]);
    });

    it("página logada que importa uma leitura sem a sessão", () => {
      expect(
        rodar(PAGINA, 'import { listar } from "@/modulos/x/consulta";'),
      ).toEqual(["sessao"]);
      expect(
        rodar(PAGINA, 'import * as x from "@/modulos/x/servico";'),
      ).toEqual(["sessao"]);
      expect(
        rodar(PAGINA, 'import { type T, ler } from "@/modulos/x/servico";'),
      ).toEqual(["sessao"]);
    });

    it("por qualquer caminho: dinâmico, export-from, require e relativo", () => {
      for (const texto of [
        'const m = await import("@/modulos/x/consulta");',
        "const m = await import(`@/modulos/x/consulta`);",
        'export { listar } from "@/modulos/x/consulta";',
        'export * from "@/modulos/x/consulta";',
        'const { listar } = require("@/modulos/x/consulta");',
        'import { listar } from "../../../modulos/x/consulta";',
        'const m = await import("../../../modulos/x/servico");',
      ]) {
        expect([texto, rodar(PAGINA, texto)]).toEqual([texto, ["sessao"]]);
      }
      // O banco, por caminho relativo, por require e por export-from.
      for (const texto of [
        'import { db } from "../../../db/cliente";',
        'const { db } = require("@/db/cliente");',
        'export { db } from "@/db/cliente";',
      ]) {
        expect([texto, rodar(PAGINA, texto)]).toEqual([texto, ["banco"]]);
      }
      // A sessão por caminho relativo vale como a sessão.
      expect(
        rodar(
          PAGINA,
          'import { exigirContexto } from "../../../modulos/identidade/sessao";\nimport { listar } from "@/modulos/x/consulta";',
        ),
      ).toEqual([]);
      // Só tipo, por export: nada em execução.
      expect(
        rodar(PAGINA, 'export type { Linha } from "@/modulos/x/consulta";'),
      ).toEqual([]);
    });

    it("e o que ela deixa passar, de propósito", () => {
      const comSessao = `import { exigirContexto } from "${SESSAO}";\nimport { listar } from "@/modulos/x/consulta";`;
      expect(rodar(PAGINA, comSessao)).toEqual([]);
      expect(
        rodar(PAGINA, 'import type { Linha } from "@/modulos/x/consulta";'),
      ).toEqual([]);
      expect(
        rodar(
          PAGINA,
          'import { type Linha, type Outra } from "@/modulos/x/consulta";',
        ),
      ).toEqual([]);
      expect(rodar(PAGINA, 'import { A } from "@/modulos/x/regras";')).toEqual(
        [],
      );
      expect(
        rodar(PAGINA, 'import { salvar } from "@/modulos/x/acoes";'),
      ).toEqual([]);
      expect(
        rodar(
          PAGINA,
          '"use client";\nimport { listar } from "@/modulos/x/consulta";',
        ),
      ).toEqual([]);
      // Fora da área logada a regra (b) não vale: a tela de entrar não tem sessão.
      expect(
        rodar(
          "src/app/entrar/page.tsx",
          'import { listar } from "@/modulos/x/consulta";',
        ),
      ).toEqual([]);
    });
  });
});
