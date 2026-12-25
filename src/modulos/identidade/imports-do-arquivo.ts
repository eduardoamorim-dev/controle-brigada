// Leitura dos imports de um arquivo, para os testes de varredura
// (paginas-leem-a-sessao, a página da ronda sem sinal e o módulo da
// plataforma). Fica fora dos arquivos de teste porque vários testes usam:
// importar um teste de dentro de outro faria os testes do primeiro rodarem
// duas vezes.
//
// Quem lê é o próprio TypeScript (a árvore do arquivo), e não uma busca no
// texto. A busca no texto já errou de dois jeitos: deixou passar import com
// comentário no meio, e, quando passou a tirar os comentários antes, tomou
// por comentário o que era expressão regular (`/\/*$/`) ou texto de tela
// (`<p>http://x</p>`) e escondeu o import que vinha depois. A árvore sabe o
// que é comentário, texto, expressão regular e JSX.
import ts from "typescript";

export type Importacao = { de: string; nomes: string[] };

/**
 * O "alvo" de um `import()` ou `require()` cujo argumento não é um texto
 * simples (uma variável, uma conta, uma crase com `${}`): não dá para saber
 * o que ele traz. Também o de um arquivo que o TypeScript não conseguiu ler
 * inteiro. Quem usa o leitor trata isto como FALHA, e não como "não importa
 * nada": o que não se lê não se aprova.
 */
export const NAO_LIDO = "<import que não dá para ler>";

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

/** O texto de um argumento, quando é texto simples; senão, undefined. */
function textoSimples(no: ts.Expression | undefined): string | undefined {
  let n = no;
  while (n && ts.isParenthesizedExpression(n)) n = n.expression;
  if (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))) {
    return n.text;
  }
  return undefined;
}

/**
 * Quantos erros de escrita o TypeScript achou ao ler. A lista existe em toda
 * árvore lida, mas não está nos tipos públicos do pacote.
 */
function errosDeLeitura(fonte: ts.SourceFile): number {
  const erros = (fonte as unknown as { parseDiagnostics?: unknown[] })
    .parseDiagnostics;
  // Sem a lista não dá para afirmar que leu bem: conta como erro.
  return erros ? erros.length : 1;
}

/**
 * Tudo o que traz código de outro arquivo: `import ... from`, `export ...
 * from`, `import "x"` só pelo efeito, `import x = require()`, `import()`
 * dinâmico e `require()`. Só o que existe em execução: `import type`,
 * `export type` e `{ type X }` ficam de fora, a não ser com `comTipos`, que
 * traz também os de tipo (e o `import("x")` escrito num tipo). No dinâmico e
 * no require não dá para saber o nome: conta como o módulo inteiro ("*").
 *
 * `import(` ou `require(` com argumento que não seja um texto simples vem
 * com o alvo NAO_LIDO; arquivo com erro de escrita, ou que se lê de dois
 * jeitos com imports diferentes, traz um NAO_LIDO a mais.
 */
export function importacoes(
  texto: string,
  arquivo = "",
  { comTipos = false } = {},
): Importacao[] {
  // O mesmo arquivo com o mesmo texto dá sempre a mesma resposta, e há teste
  // que repete a varredura inteira dezenas de vezes trocando um arquivo só.
  // A chave leva o texto inteiro: texto diferente nunca aproveita leitura
  // de outro.
  const chave = `${comTipos ? 1 : 0}\u0000${arquivo}\u0000${texto}`;
  let lidas = JA_LIDAS.get(chave);
  if (!lidas) {
    lidas = ler(texto, arquivo, comTipos);
    JA_LIDAS.set(chave, lidas);
  }
  // Uma cópia: quem recebe pode mexer na lista sem estragar a guardada.
  return lidas.map((i) => ({ de: i.de, nomes: [...i.nomes] }));
}

const JA_LIDAS = new Map<string, Importacao[]>();

function ler(texto: string, arquivo: string, comTipos: boolean): Importacao[] {
  // Em arquivo .ts, `<T>valor` é troca de tipo; em .tsx, é tela. Quem diz
  // qual é o caso é a EXTENSÃO DE VERDADE do arquivo:
  //   - nome terminado em .ts ou .tsx: lê-se desse jeito, e só desse. Se der
  //     erro, o arquivo sai marcado como não lido; não se tenta o outro;
  //   - nome sem extensão (quem chama não sabe qual é): lê-se dos DOIS
  //     jeitos. Um só sem erro: vale esse. Os dois sem erro e com os mesmos
  //     imports: tanto faz. Os dois sem erro e com imports DIFERENTES: não
  //     dá para saber qual é o certo, e sai marcado como não lido. Dá para
  //     escrever um arquivo assim de propósito: um import() que, lido como
  //     tela, vira texto dentro de uma etiqueta.
  const tipos = /\.tsx$/.test(arquivo)
    ? [ts.ScriptKind.TSX]
    : /\.ts$/.test(arquivo)
      ? [ts.ScriptKind.TS]
      : [ts.ScriptKind.TSX, ts.ScriptKind.TS];
  // Os dois jeitos só leem diferente onde há um "<" (etiqueta de tela ou
  // troca de tipo). Sem nenhum no texto, a segunda leitura seria igual à
  // primeira, e não se faz.
  const jeitos = texto.includes("<") ? tipos : tipos.slice(0, 1);
  const lidas = jeitos.map((tipo) =>
    ts.createSourceFile(
      arquivo || "arquivo.tsx",
      texto,
      ts.ScriptTarget.Latest,
      // Sem guardar o pai de cada nó: só se desce pela árvore.
      false,
      tipo,
    ),
  );
  const colhidas = lidas.map((fonte) => ({
    limpa: errosDeLeitura(fonte) === 0,
    achadas: colher(fonte, arquivo, comTipos),
  }));
  const limpas = colhidas.filter((c) => c.limpa);
  const naoLido: Importacao = { de: NAO_LIDO, nomes: ["*"] };
  // Arquivo que o TypeScript não leu inteiro de jeito nenhum: o que vem
  // depois do erro pode ter sido lido de outro jeito. Não se aprova.
  if (limpas.length === 0) return [...colhidas[0].achadas, naoLido];
  const chave = (achadas: Importacao[]) =>
    JSON.stringify(achadas.map((i) => [i.de, [...i.nomes].sort()]).sort());
  if (
    limpas.length === 2 &&
    chave(limpas[0].achadas) !== chave(limpas[1].achadas)
  ) {
    return [...limpas[0].achadas, naoLido];
  }
  return limpas[0].achadas;
}

/** Os imports de uma árvore já lida. */
function colher(
  fonte: ts.SourceFile,
  arquivo: string,
  comTipos: boolean,
): Importacao[] {
  const achadas: Importacao[] = [];
  const pegar = (de: string | undefined, nomes: string[]) =>
    achadas.push({
      de: de === undefined ? NAO_LIDO : alvo(arquivo, de),
      nomes,
    });

  const visitar = (no: ts.Node): void => {
    if (ts.isImportDeclaration(no)) {
      const clausula = no.importClause;
      const de = textoSimples(no.moduleSpecifier);
      if (!clausula) pegar(de, ["*"]);
      else if (comTipos || !clausula.isTypeOnly) {
        const nomes: string[] = [];
        if (clausula.name) nomes.push("default");
        const ligados = clausula.namedBindings;
        if (ligados && ts.isNamespaceImport(ligados)) nomes.push("*");
        if (ligados && ts.isNamedImports(ligados)) {
          for (const e of ligados.elements) {
            if (comTipos || !e.isTypeOnly) {
              nomes.push((e.propertyName ?? e.name).text);
            }
          }
        }
        // `import { type A, type B }`: nada em execução. `import {} from`
        // ainda roda o módulo.
        const soTipos =
          nomes.length === 0 &&
          ligados !== undefined &&
          ts.isNamedImports(ligados) &&
          ligados.elements.length > 0;
        if (!soTipos) pegar(de, nomes.length > 0 ? nomes : ["*"]);
      }
    } else if (ts.isExportDeclaration(no) && no.moduleSpecifier) {
      if (comTipos || !no.isTypeOnly) {
        const de = textoSimples(no.moduleSpecifier);
        const ligados = no.exportClause;
        if (!ligados || ts.isNamespaceExport(ligados)) pegar(de, ["*"]);
        else {
          const nomes = ligados.elements
            .filter((e) => comTipos || !e.isTypeOnly)
            .map((e) => (e.propertyName ?? e.name).text);
          if (nomes.length > 0 || ligados.elements.length === 0) {
            pegar(de, nomes.length > 0 ? nomes : ["*"]);
          }
        }
      }
    } else if (
      ts.isImportEqualsDeclaration(no) &&
      ts.isExternalModuleReference(no.moduleReference)
    ) {
      if (comTipos || !no.isTypeOnly) {
        pegar(textoSimples(no.moduleReference.expression), ["*"]);
      }
    } else if (ts.isCallExpression(no)) {
      const chamado = no.expression;
      const ehImport = chamado.kind === ts.SyntaxKind.ImportKeyword;
      // `require(...)` e também `module.require(...)`.
      const ehRequire =
        (ts.isIdentifier(chamado) && chamado.text === "require") ||
        (ts.isPropertyAccessExpression(chamado) &&
          chamado.name.text === "require");
      if (ehImport || ehRequire) pegar(textoSimples(no.arguments[0]), ["*"]);
    } else if (comTipos && ts.isImportTypeNode(no)) {
      // `typeof import("x")`, escrito num tipo.
      const argumento = no.argument;
      pegar(
        ts.isLiteralTypeNode(argumento) && ts.isStringLiteral(argumento.literal)
          ? argumento.literal.text
          : undefined,
        ["*"],
      );
    }
    ts.forEachChild(no, visitar);
  };
  visitar(fonte);
  return achadas;
}
