// O que o comando imprime no terminal vem do banco, e a aplicação consegue
// gravar auditoria SEM empresa com o texto que quiser (regra auditoria_inserir,
// da migração 0001). Texto de banco impresso cru num terminal pode mexer nele:
// sequências de escape mudam cor, apagam a linha de cima, trocam o título, e
// caracteres de direção fazem um texto parecer outro. Por isso nada vai para a
// tela sem passar por aqui.

/**
 * Caracteres que não se imprimem: os de controle (inclusive ESC, quebra de
 * linha e tabulação), o DEL, os de controle de 8 bits, as marcas de direção
 * de texto, os separadores de linha e parágrafo e o caractere de largura zero.
 */
const NAO_SE_IMPRIME =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: é exatamente o que se quer tirar
  /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/**
 * Um campo da linha da trilha: o texto limpo, ENTRE ASPAS, com as aspas e a
 * barra de dentro escapadas. Sem as aspas, um valor com espaços e "por=x"
 * dentro se fazia passar por outros campos da mesma linha. Vazio é um traço
 * sem aspas: `"-"` é o texto "-", e `-` é campo sem valor.
 */
export function campo(valor: unknown, maximo = 120): string {
  if (valor === null || valor === undefined) return "-";
  const limpo = paraOTerminal(valor, maximo);
  return `"${limpo.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Texto do banco, pronto para uma linha de terminal: limpo e com tamanho. */
export function paraOTerminal(valor: unknown, maximo = 120): string {
  if (valor === null || valor === undefined) return "-";
  const limpo = String(valor).replace(NAO_SE_IMPRIME, "?");
  return limpo.length > maximo ? `${limpo.slice(0, maximo - 1)}…` : limpo;
}
