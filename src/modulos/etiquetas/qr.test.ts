import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { ehCodigoDoQr, situacaoDaImpressao } from "./endereco";
import { modulosDoQr, svgDoQr } from "./qr";

const ENDERECO = "https://controlebrigada.tech/q/mR3xT0kQ8vLzP2wY";

/** Desenha os quadradinhos em pontos e lê como um celular leria. */
function ler(texto: string) {
  const modulos = modulosDoQr(texto);
  const [margem, ponto] = [4, 4];
  const lado = (modulos.length + 2 * margem) * ponto;
  const pontos = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const escuro =
        modulos[Math.floor(y / ponto) - margem]?.[
          Math.floor(x / ponto) - margem
        ];
      if (escuro) pontos.fill(0, (y * lado + x) * 4, (y * lado + x) * 4 + 3);
    }
  }
  return jsQR(pontos, lado, lado)?.data;
}

describe("o QR da etiqueta", () => {
  it("é lido e devolve o endereço", () => {
    expect(ler(ENDERECO)).toBe(ENDERECO);
    // Nível Q, 37 quadradinhos: o que foi conferido no desenho.
    expect(modulosDoQr(ENDERECO)).toHaveLength(37);
  });

  it("vem com a margem branca, em preto no branco", () => {
    const svg = svgDoQr(ENDERECO);
    expect(svg).toContain('viewBox="0 0 45 45"');
    expect(svg).toContain('fill="#000"');
    expect(svg).not.toContain("currentColor");
  });
});

describe("o código do endereço", () => {
  it("só o formato certo", () => {
    expect(ehCodigoDoQr("mR3xT0kQ8vLzP2wY")).toBe(true);
    for (const torto of [
      "",
      "curto",
      "mR3xT0kQ8vLzP2wYx",
      "mR3xT0kQ8vLz/2wY",
      "https://mau.test",
      "//mau.test/abcde",
      "mR3xT0kQ8vLz%2F2",
      "mR3xT0kQ8vLzP2w\n",
    ]) {
      expect(ehCodigoDoQr(torto), torto).toBe(false);
    }
  });
});

describe("imprimir", () => {
  it("em produção, só com https e fora do localhost", () => {
    const com = (e: string) => situacaoDaImpressao("production", e);
    expect(com("https://controlebrigada.tech")).toBe("liberada");
    expect(com("http://controlebrigada.tech")).toBe("bloqueada");
    expect(com("https://localhost:3000")).toBe("bloqueada");
    expect(situacaoDaImpressao("development", "http://localhost:3000")).toBe(
      "teste",
    );
  });
});
