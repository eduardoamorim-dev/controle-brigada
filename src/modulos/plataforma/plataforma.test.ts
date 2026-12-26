import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importacoes, NAO_LIDO } from "../identidade/imports-do-arquivo";
import { campo, paraOTerminal } from "./texto";

describe("texto do banco antes de ir para o terminal", () => {
  it.each([
    [
      "sequência de escape (cor, apagar linha)",
      "a\u001b[2K\u001b[31mb",
      "a?[2K?[31mb",
    ],
    [
      "quebra de linha e tabulação",
      "linha 1\nlinha 2\tfim\r",
      "linha 1?linha 2?fim?",
    ],
    ["troca de título do terminal", "\u001b]0;outro\u0007x", "?]0;outro?x"],
    ["controle de 8 bits", "a\u009bb\u0085c", "a?b?c"],
    ["texto que se lê ao contrário", "abc\u202egpj.exe", "abc?gpj.exe"],
    ["largura zero e marca de ordem", "a\u200bb\ufeffc\u2066d", "a?b?c?d"],
    ["nulo no meio", "a\u0000b", "a?b"],
  ])("tira %s", (_nome, entrada, esperado) => {
    expect(paraOTerminal(entrada)).toBe(esperado);
  });

  it("deixa passar o texto comum, com acento", () => {
    expect(paraOTerminal("Condomínio São João — bloco 2")).toBe(
      "Condomínio São João — bloco 2",
    );
  });

  it("vazio vira traço, e texto longo é cortado", () => {
    expect(paraOTerminal(null)).toBe("-");
    expect(paraOTerminal(undefined)).toBe("-");
    const cortado = paraOTerminal("x".repeat(500), 40);
    expect(cortado).toHaveLength(40);
    expect(cortado.endsWith("…")).toBe(true);
  });
});

// Cada campo da linha da trilha sai entre aspas: um valor com espaços e
// "por=x" dentro não se faz passar por outros campos.
describe("um campo da linha da trilha", () => {
  it("vai entre aspas, e vazio é um traço sem aspas", () => {
    expect(campo("a@exemplo.test")).toBe('"a@exemplo.test"');
    expect(campo(null)).toBe("-");
    expect(campo(undefined)).toBe("-");
    // O texto "-" não se confunde com campo vazio.
    expect(campo("-")).toBe('"-"');
    expect(campo("")).toBe('""');
  });

  it("as aspas e a barra de dentro saem escapadas", () => {
    expect(campo('a  por="b"')).toBe('"a  por=\\"b\\""');
    // Barra no fim não come a aspa que fecha.
    expect(campo("fim\\")).toBe('"fim\\\\"');
    expect(campo('\\"')).toBe('"\\\\\\""');
  });

  it("limpa e corta como o resto do que vai para a tela", () => {
    expect(campo("a\u001b[31mb\nc")).toBe('"a?[31mb?c"');
    expect(campo("abcdef", 4)).toBe('"abc…"');
  });
});

// A conexão do dono do banco não pode chegar a nenhuma tela nem a nenhuma
// ação: ela passa por cima do que separa as empresas. Só os roteiros de
// `scripts/`, rodados à mão no servidor, importam o módulo da plataforma.
describe("só os roteiros do servidor usam a conexão do dono", () => {
  const RAIZ = process.cwd();

  function varrer(pasta: string, achados: string[] = []) {
    for (const nome of readdirSync(join(RAIZ, pasta))) {
      const caminho = `${pasta}/${nome}`;
      if (statSync(join(RAIZ, caminho)).isDirectory()) varrer(caminho, achados);
      else if (/\.tsx?$/.test(nome)) achados.push(caminho);
    }
    return achados;
  }

  const usam = (arquivo: string) =>
    importacoes(readFileSync(join(RAIZ, arquivo), "utf8"), arquivo).some(
      // `import(variavel)` não dá para ler pelo texto: conta como se
      // importasse a plataforma. O que não se lê não se aprova.
      (i) => i.de.startsWith("@/modulos/plataforma") || i.de === NAO_LIDO,
    );

  it("nada em src, fora do próprio módulo, importa a plataforma", () => {
    const deFora = varrer("src").filter(
      (a) => !a.startsWith("src/modulos/plataforma/"),
    );
    expect(deFora.length).toBeGreaterThan(100);
    expect(deFora.filter(usam)).toEqual([]);
    // Lê e interpreta todos os arquivos de src, e roda junto com o resto da
    // suíte: com a máquina cheia, os 5 segundos de sempre não bastam.
  }, 30_000);

  it("os roteiros usam (senão a varredura não enxerga import nenhum)", () => {
    expect(varrer("scripts").filter(usam).sort()).toEqual([
      "scripts/anunciantes-cadastrar.ts",
      "scripts/anunciantes-desativar.ts",
      "scripts/anunciantes-editar.ts",
      "scripts/anunciantes-listar.ts",
      "scripts/anunciantes-reativar.ts",
      "scripts/atualizar-chefe.ts",
      "scripts/auditoria-da-plataforma.ts",
      "scripts/criar-superadmin.ts",
      "scripts/exportar-empresa.ts",
      "scripts/listar-empresas.ts",
      "scripts/reativar-empresa.ts",
      "scripts/remover-superadmin.ts",
      "scripts/suspender-empresa.ts",
      // O teste do código de saída: só o tipo do dono e a classe da recusa.
      "scripts/terminal-do-dono.test.ts",
      "scripts/terminal-do-dono.ts",
    ]);
  });

  it("os comandos não puxam a conexão nem a configuração da aplicação", () => {
    // Seguindo os imports a partir dos roteiros: nada chega em @/db nem em
    // @/env. Os comandos rodam só com a conexão do dono, mesmo num servidor
    // em que a aplicação não esteja configurada.
    const vistos = new Set<string>();
    const fila = varrer("scripts")
      .filter(usam)
      .map((a) => `@/../${a.replace(/\.ts$/, "")}`);
    const ler = (alvo: string) => {
      const base = alvo.startsWith("@/../")
        ? join(RAIZ, alvo.slice(5))
        : join(RAIZ, alvo.replace("@/", "src/"));
      for (const fim of [".ts", ".tsx", "/index.ts"]) {
        try {
          return {
            texto: readFileSync(base + fim, "utf8"),
            arquivo: `${base.slice(RAIZ.length + 1).replaceAll("\\", "/")}${fim}`,
          };
        } catch {
          // tenta o próximo
        }
      }
      return null;
    };
    for (let alvo = fila.shift(); alvo; alvo = fila.shift()) {
      if (vistos.has(alvo)) continue;
      vistos.add(alvo);
      const lido = ler(alvo);
      if (!lido) continue;
      for (const { de } of importacoes(lido.texto, lido.arquivo)) {
        if (de.startsWith("@/") || de === NAO_LIDO) fila.push(de);
        else if (de.startsWith("scripts/")) fila.push(`@/../${de}`);
      }
    }
    const lista = [...vistos];
    expect(lista).toContain("@/modulos/plataforma/comandos");
    expect(lista).toContain("@/modulos/plataforma/dono");
    expect(
      lista.filter(
        (a) => a === "@/env" || a.startsWith("@/db") || a === NAO_LIDO,
      ),
    ).toEqual([]);
  });

  it("o módulo não tem ação do servidor", () => {
    for (const arquivo of varrer("src/modulos/plataforma")) {
      expect(readFileSync(join(RAIZ, arquivo), "utf8"), arquivo).not.toMatch(
        /^\s*["']use server["']/m,
      );
    }
  });
});
