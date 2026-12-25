// Leitura dos imports de um arquivo pelo texto, para os testes de varredura
// (paginas-leem-a-sessao e a página da ronda sem sinal). Fica fora dos
// arquivos de teste porque dois testes usam: importar um teste de dentro de
// outro faria os testes do primeiro rodarem duas vezes.

export type Importacao = { de: string; nomes: string[] };

/**
 * O alvo como "@/...", venha como vier: caminho relativo até o módulo
 * ("../../../modulos/x/consulta") é o mesmo arquivo com outro nome.
 */
export function alvo(arquivo: string, de: string): string {
  if (!de.startsWith(".")) return de;
  const partes = arquivo.split("/").slice(0, -1);
  for (const parte of de.split("/")) {
    if (parte === "..") partes.pop();
    else if (parte !== ".") partes.push(parte);
  }
  const inteiro = partes.join("/");
  return inteiro.startsWith("src/") ? `@/${inteiro.slice(4)}` : inteiro;
}

/**
 * Tudo o que traz código de outro arquivo: `import ... from`, `export ...
 * from`, `import()` dinâmico e `require()`. Só o que existe em execução:
 * `import type`, `export type` e `{ type X }` ficam de fora. No dinâmico e no
 * require não dá para saber o nome: conta como o módulo inteiro ("*").
 */
export function importacoes(texto: string, arquivo = ""): Importacao[] {
  const achadas: Importacao[] = [];
  const estatico =
    /\b(?:import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*["']([^"']+)["']/g;
  for (const m of texto.matchAll(estatico)) {
    if (m[1]) continue;
    const corpo = m[2] ?? "";
    const chaves = corpo.match(/\{([^}]*)\}/)?.[1];
    const nomes = (chaves ?? "")
      .split(",")
      .map((n) => n.trim())
      .filter((n) => n && !n.startsWith("type "))
      .map((n) => n.split(/\s+as\s+/)[0]);
    const fora = corpo
      .replace(/\{[^}]*\}/, "")
      .replace(/,/g, "")
      .trim();
    if (fora) nomes.push(fora.startsWith("*") ? "*" : "default");
    // `import { type A, type B }`: nada em execução.
    if (chaves !== undefined && nomes.length === 0) continue;
    achadas.push({ de: alvo(arquivo, m[3]), nomes });
  }
  // import("...") e require("..."), com aspas ou crase sem interpolação, e
  // `import "..."` só pelo efeito.
  const solto =
    /\b(?:import|require)\s*\(\s*["'`]([^"'`$]+)["'`]|\bimport\s+["']([^"']+)["']/g;
  for (const m of texto.matchAll(solto)) {
    achadas.push({ de: alvo(arquivo, m[1] ?? m[2]), nomes: ["*"] });
  }
  return achadas;
}
