import qrcode from "qrcode-generator";

/** A margem branca que o leitor precisa, em quadradinhos. */
const MARGEM = 4;

/** Os quadradinhos do QR, sem a margem. Nível Q: aguenta etiqueta arranhada. */
export function modulosDoQr(texto: string): boolean[][] {
  const qr = qrcode(0, "Q");
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, linha) =>
    Array.from({ length: n }, (_, coluna) => qr.isDark(linha, coluna)),
  );
}

/**
 * O QR em SVG, para imprimir em qualquer tamanho. Sempre preto no branco, mesmo
 * no tema escuro: é o papel, não a tela.
 */
export function svgDoQr(texto: string): string {
  const modulos = modulosDoQr(texto);
  const lado = modulos.length + 2 * MARGEM;
  const traco = modulos
    .flatMap((linha, y) =>
      linha.map((escuro, x) =>
        escuro ? `M${x + MARGEM} ${y + MARGEM}h1v1h-1z` : "",
      ),
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${lado}v${lado}H0z"/><path fill="#000" d="${traco}"/></svg>`;
}
