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
 * O "alvo" de um `import()` ou `require()` cujo argumento não é um texto
 * simples (uma variável, uma conta, uma crase com `${}`): não dá para saber
 * pelo texto o que ele traz. Quem usa o leitor trata isto como FALHA, e não
 * como "não importa nada": o que não se lê não se aprova.
 */
export const NAO_LIDO = "<import que não dá para ler>";

/**
 * O texto sem os comentários, com o resto no lugar (as quebras de linha
 * ficam). Texto entre aspas e entre crases é copiado como está: "http://x"
 * não é comentário.
 *
 * Sem isto, um comentário no meio de um import escondia o import inteiro
 * (`import { a, // don't` ... `} from "x"`), e um comentário antes do texto
 * escondia o import dinâmico (um comentário de bloco entre `import(` e o texto).
 *
 * Limites conhecidos. Ele não entende expressão regular escrita no código
 * nem texto de tela em JSX, e ali erra para o lado de ESCONDER código:
 *   - `//` (como em `<p>http://x</p>`): o resto daquela linha some;
 *   - barra e asterisco juntos (uma expressão regular com `[/*]`): tudo some
 *     até o próximo fim de comentário de bloco, ou até o fim do arquivo;
 *   - uma crase sozinha: daí em diante código e texto ficam trocados.
 * Hoje nenhum arquivo do projeto cai nisso (o leitor antigo e este acham os
 * mesmos imports em todos). Regra que não pode ficar cega lê o texto cru.
 */
export function semComentarios(texto: string): string {
  let saida = "";
  // Onde estamos: no código, ou dentro de uma crase. Dentro de `${ }` volta a
  // ser código, e a pilha lembra de qual crase ele saiu e quantas chaves abriu.
  const pilha: { crase: boolean; chaves: number }[] = [
    { crase: false, chaves: 0 },
  ];
  let i = 0;
  while (i < texto.length) {
    const topo = pilha[pilha.length - 1];
    const c = texto[i];
    const d = texto[i + 1];
    if (topo.crase) {
      if (c === "\\") {
        saida += c + (d ?? "");
        i += 2;
      } else if (c === "`") {
        saida += c;
        pilha.pop();
        i++;
      } else if (c === "$" && d === "{") {
        saida += "${";
        pilha.push({ crase: false, chaves: 0 });
        i += 2;
      } else {
        saida += c;
        i++;
      }
      continue;
    }
    if (c === "/" && d === "/") {
      while (i < texto.length && texto[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && d === "*") {
      const fim = texto.indexOf("*/", i + 2);
      const trecho = texto.slice(i, fim === -1 ? texto.length : fim + 2);
      // Um espaço no lugar, para `a/* */b` não virar `ab`; as linhas ficam.
      saida += ` ${trecho.replace(/[^\n]/g, "")}`;
      i += trecho.length;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < texto.length && texto[j] !== c && texto[j] !== "\n") {
        j += texto[j] === "\\" ? 2 : 1;
      }
      saida += texto.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "`") {
      saida += c;
      pilha.push({ crase: true, chaves: 0 });
      i++;
      continue;
    }
    if (c === "{") topo.chaves++;
    if (c === "}") {
      // Fecha o `${ }` de uma crase: volta para dentro dela.
      if (topo.chaves === 0 && pilha.length > 1) {
        pilha.pop();
        saida += c;
        i++;
        continue;
      }
      topo.chaves--;
    }
    saida += c;
    i++;
  }
  return saida;
}

/** O argumento de `import(` ou `require(`, quando é um texto simples. */
const TEXTO_SIMPLES = /^\s*(?:"([^"\\\n]+)"|'([^'\\\n]+)'|`([^`$\\]+)`)\s*[,)]/;

/**
 * Tudo o que traz código de outro arquivo: `import ... from`, `export ...
 * from`, `import()` dinâmico e `require()`. Só o que existe em execução:
 * `import type`, `export type` e `{ type X }` ficam de fora. No dinâmico e no
 * require não dá para saber o nome: conta como o módulo inteiro ("*").
 *
 * Os comentários saem antes de procurar. `import(` ou `require(` com
 * argumento que não seja um texto simples vem com o alvo NAO_LIDO.
 */
export function importacoes(textoCru: string, arquivo = ""): Importacao[] {
  const texto = semComentarios(textoCru);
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
  // import("...") e require("..."): com texto simples, o alvo é o texto; com
  // qualquer outra coisa (variável, conta, crase com `${}`), NAO_LIDO.
  for (const m of texto.matchAll(/\b(?:import|require)\s*\(/g)) {
    const resto = texto.slice((m.index ?? 0) + m[0].length);
    const simples = TEXTO_SIMPLES.exec(resto);
    const de = simples?.[1] ?? simples?.[2] ?? simples?.[3];
    achadas.push({
      de: de === undefined ? NAO_LIDO : alvo(arquivo, de),
      nomes: ["*"],
    });
  }
  // `import "..."` só pelo efeito.
  for (const m of texto.matchAll(/\bimport\s+["']([^"']+)["']/g)) {
    achadas.push({ de: alvo(arquivo, m[1]), nomes: ["*"] });
  }
  return achadas;
}
