// Sem servidor: o componente da tela monta o arquivo com as frases dele.

/** O Excel executa a célula que começa assim; o apóstrofo a torna texto. */
const FORMULA = /^(?:[\t\r\n]|[=+\-@])/;
/** Espaços e o que não se vê (como o de largura zero) antes do começo. */
const INVISIVEIS = /^[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]+/u;

const celula = (valor: string) => {
  // "＝" de largura inteira também vira fórmula em algumas planilhas.
  const texto =
    FORMULA.test(valor) ||
    FORMULA.test(valor.normalize("NFKC").replace(INVISIVEIS, ""))
      ? `'${valor}`
      : valor;
  return `"${texto.replaceAll('"', '""')}"`;
};

/** Separado por ";", com a marca que o Excel pede para os acentos. */
export function montarCsv(linhas: string[][]): string {
  const corpo = linhas.map((l) => l.map(celula).join(";")).join("\r\n");
  return `\uFEFF${corpo}\r\n`;
}
