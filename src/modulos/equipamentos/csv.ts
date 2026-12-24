// Leitor de CSV, sem servidor e sem biblioteca: o arquivo vem de fora, então
// cada caso estranho precisa de uma resposta que a gente escolheu.

export class ArquivoRecusado extends Error {}

const SALVE_ASSIM =
  'No Excel, use "Salvar como" e escolha "CSV UTF-8 (delimitado por vírgulas)".';

/**
 * Os bytes viram texto. Hoje só UTF-8, com ou sem a marca do Excel; outra
 * codificação (o CSV antigo do Excel) entra aqui, sem mexer no leitor.
 */
export function decodificar(bytes: Uint8Array): string {
  try {
    // `fatal`: um "ç" em Windows-1252 recusa em vez de virar "�" no cadastro.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false })
      .decode(bytes)
      .replace(/^\uFEFF/, "");
  } catch {
    throw new ArquivoRecusado(
      `O arquivo não está em UTF-8, e os acentos sairiam trocados. ${SALVE_ASSIM}`,
    );
  }
}

export type Registro = {
  /** A linha na planilha: o cabeçalho é a 1. */
  linha: number;
  celulas: string[];
};

/**
 * O Excel em português separa com ";"; o resto do mundo, com ",". Vale o que
 * aparece no cabeçalho, fora das aspas.
 */
function separadorDe(texto: string): ";" | "," {
  let entreAspas = false;
  let virgula = false;
  for (const c of texto) {
    if (c === '"') entreAspas = !entreAspas;
    else if (entreAspas) continue;
    else if (c === ";") return ";";
    else if (c === ",") virgula = true;
    else if (c === "\n" || c === "\r") break;
  }
  return virgula ? "," : ";";
}

/**
 * As linhas da planilha, cada uma com as suas células. Linha toda vazia não
 * conta (o Excel deixa várias no fim), mas a numeração continua a da planilha.
 * Para no registro que passa de `maximo`: quem chama recusa pelo tamanho.
 */
export function lerCsv(texto: string, maximo: number): Registro[] {
  const separador = separadorDe(texto);
  const registros: Registro[] = [];
  let celulas: string[] = [];
  let celula = "";
  let linha = 1;
  // "inicio": nada lido da célula. "aspas": dentro delas. "fechou": depois da
  // aspa final, só cabe separador ou fim de linha.
  let estado: "inicio" | "solta" | "aspas" | "fechou" = "inicio";

  const fecharLinha = () => {
    celulas.push(celula);
    if (celulas.some((c) => c.trim() !== ""))
      registros.push({ linha, celulas });
    celulas = [];
    celula = "";
    estado = "inicio";
    linha += 1;
  };

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (estado === "aspas") {
      if (c !== '"') celula += c;
      else if (texto[i + 1] === '"') {
        celula += '"';
        i += 1;
      } else estado = "fechou";
      continue;
    }
    if (c === separador) {
      celulas.push(celula);
      celula = "";
      estado = "inicio";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i += 1;
      fecharLinha();
      if (registros.length > maximo) return registros;
    } else if (estado === "fechou") {
      throw new ArquivoRecusado(
        `Na linha ${linha} há texto depois de uma aspa que fecha a célula. Abra o arquivo na planilha e salve de novo como CSV.`,
      );
    } else if (c === '"' && estado === "inicio") {
      estado = "aspas";
    } else {
      // Aspa no meio de uma célula sem aspas é texto: 2" de diâmetro.
      celula += c;
      estado = "solta";
    }
  }
  if (estado === "aspas") {
    throw new ArquivoRecusado(
      `Na linha ${linha} há uma aspa que abre e não fecha. Abra o arquivo na planilha e salve de novo como CSV.`,
    );
  }
  if (celula !== "" || celulas.length > 0 || estado === "fechou") fecharLinha();
  return registros;
}
