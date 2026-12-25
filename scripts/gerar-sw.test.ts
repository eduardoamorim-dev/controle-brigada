import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { estaticosDoHtml, gerar } from "./gerar-sw";
import { conferirLista, swQueDesliga, swQueGuarda } from "./sw";

const pastas: string[] = [];
const pasta = () => {
  const p = mkdtempSync(join(tmpdir(), "brigada-sw-"));
  pastas.push(p);
  return p;
};
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});
const gerado = (raiz: string) => join(raiz, "public", "sw.js");
const A = "/_next/static/chunks/a1b2.js";

describe("gerar public/sw.js", () => {
  it("sem a variável, ou com outro valor, sai o que desliga", () => {
    for (const v of [undefined, "", "desligado", "sim"]) {
      const raiz = pasta();
      expect(gerar(raiz, v)).toBe("desligado");
      expect(readFileSync(gerado(raiz), "utf8")).toBe(swQueDesliga());
    }
  });

  it("ligado, com lista e identificação boas, sai o que guarda", () => {
    const raiz = pasta();
    const fontes = { estaticos: () => [A], versao: () => "v7" };
    expect(gerar(raiz, "ligado", fontes)).toBe("ligado");
    expect(readFileSync(gerado(raiz), "utf8")).toBe(
      swQueGuarda({ versao: "v7", estaticos: [A] }),
    );
  });

  it("ligado com lista vazia falha e não escreve nada", () => {
    const raiz = pasta();
    expect(() =>
      gerar(raiz, "ligado", { estaticos: () => [], versao: () => "v7" }),
    ).toThrow(/vazia/);
    expect(existsSync(gerado(raiz))).toBe(false);
  });

  it("ligado com endereço fora da lista permitida falha e não escreve nada", () => {
    const raiz = pasta();
    expect(() =>
      gerar(raiz, "ligado", {
        estaticos: () => [A, "/painel"],
        versao: () => "v7",
      }),
    ).toThrow(/fora da lista/);
    expect(existsSync(gerado(raiz))).toBe(false);
  });

  it("ligado de verdade: a lista sai do HTML que o build deixou pronto", () => {
    const raiz = pasta();
    const onde = join(raiz, ".next", "server", "app", "rondas");
    mkdirSync(onde, { recursive: true });
    writeFileSync(join(raiz, ".next", "BUILD_ID"), "abc123\n");
    writeFileSync(
      join(onde, "sem-sinal.html"),
      `<link rel="stylesheet" href="/_next/static/chunks/c1.css"/><script src="/_next/static/chunks/a1.js" async=""></script><script>self.__next_f.push([1,"x:[\\"/_next/static/chunks/b2.js\\",\\"/_next/static/chunks/a1.js\\"]"])</script><link href="/_next/static/media/f.p.woff2"/>`,
    );
    expect(gerar(raiz, "ligado")).toBe("ligado");
    expect(readFileSync(gerado(raiz), "utf8")).toBe(
      swQueGuarda({
        versao: "abc123",
        estaticos: [
          "/_next/static/chunks/a1.js",
          "/_next/static/chunks/b2.js",
          "/_next/static/chunks/c1.css",
          "/_next/static/media/f.p.woff2",
        ],
      }),
    );
  });

  it("ligado sem a página pronta (antes do build) falha e não escreve nada", () => {
    const raiz = pasta();
    expect(() => gerar(raiz, "ligado")).toThrow(/next build/);
    expect(existsSync(gerado(raiz))).toBe(false);
  });

  it("HTML sem nenhum endereço: lista vazia, falha", () => {
    const raiz = pasta();
    const onde = join(raiz, ".next", "server", "app", "rondas");
    mkdirSync(onde, { recursive: true });
    writeFileSync(join(raiz, ".next", "BUILD_ID"), "abc123");
    writeFileSync(
      join(onde, "sem-sinal.html"),
      "<html><body>nada</body></html>",
    );
    expect(() => gerar(raiz, "ligado")).toThrow(/vazia/);
    expect(existsSync(gerado(raiz))).toBe(false);
  });
});

describe("os endereços que aparecem no HTML", () => {
  it("acha em atributo e no texto embutido, sem repetir", () => {
    expect(
      estaticosDoHtml(
        `<script src="/_next/static/chunks/a.js"></script>["\\"/_next/static/chunks/b.js\\"","/_next/static/chunks/a.js"] url(/_next/static/media/f.woff2)`,
      ).sort(),
    ).toEqual([
      "/_next/static/chunks/a.js",
      "/_next/static/chunks/b.js",
      "/_next/static/media/f.woff2",
    ]);
  });

  it("não corta em caractere estranho: o endereço ruim chega inteiro e derruba o build", () => {
    for (const ruim of [
      "/_next/static/chunks/a.js?v=1",
      "/_next/static/chunks/%5Bx%5D.js",
      "/_next/static/chunks/a.js.map",
      "/_next/static/media/foto.png",
      "/_next/static/chunks/@x.js",
    ]) {
      expect(estaticosDoHtml(`<script src="${ruim}">`), ruim).toEqual([ruim]);
      expect(() => conferirLista(estaticosDoHtml(`"${ruim}"`)), ruim).toThrow(
        /fora da lista/,
      );
    }
  });

  it("endereço de fora de /_next/static/ não entra", () => {
    expect(
      estaticosDoHtml(`<a href="/painel"><img src="/_next/image?url=x">`),
    ).toEqual([]);
  });
});
