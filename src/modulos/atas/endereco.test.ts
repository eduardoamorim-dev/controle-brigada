import { describe, expect, it } from "vitest";
import {
  ATAS_SEM_FILTRO,
  enderecoDaAta,
  enderecoDeAtas,
  lerEstadoDeAtas,
  lerVersaoDaAta,
  PAGINA_MAXIMA_DE_ATAS,
} from "./endereco";

describe("endereço da lista de atas", () => {
  it("sem nada no endereço é a lista inteira, na primeira página", () => {
    expect(lerEstadoDeAtas({})).toEqual(ATAS_SEM_FILTRO);
    expect(enderecoDeAtas()).toBe("/atas");
  });

  it("lê o link do Início: só as minhas", () => {
    expect(lerEstadoDeAtas({ meus: "1" }).meus).toBe(true);
    expect(enderecoDeAtas({ meus: true })).toBe("/atas?meus=1");
  });

  it("ignora o que não é da lista fechada nem número inteiro", () => {
    expect(
      lerEstadoDeAtas({ situacao: "apagada", meus: "sim", pagina: "1e3" }),
    ).toEqual(ATAS_SEM_FILTRO);
    expect(lerEstadoDeAtas({ pagina: "-2" }).pagina).toBe(0);
    expect(lerEstadoDeAtas({ pagina: "2.5" }).pagina).toBe(0);
  });

  it("fica com o primeiro valor de uma chave repetida", () => {
    expect(
      lerEstadoDeAtas({ situacao: ["publicada", "rascunho"] }).situacao,
    ).toBe("publicada");
  });

  it("corta a página no teto", () => {
    expect(lerEstadoDeAtas({ pagina: "999999999" }).pagina).toBe(
      PAGINA_MAXIMA_DE_ATAS,
    );
  });

  it("o que o montador escreve o leitor lê de volta", () => {
    const estado = { situacao: "cancelada", meus: true, pagina: 3 } as const;
    const endereco = enderecoDeAtas(estado);
    expect(endereco).toBe("/atas?situacao=cancelada&meus=1&pagina=3");
    const lido = Object.fromEntries(new URL(endereco, "http://x").searchParams);
    expect(lerEstadoDeAtas(lido)).toEqual(estado);
  });
});

describe("endereço da página da ata", () => {
  it("a versão é um inteiro de 1 em diante", () => {
    expect(lerVersaoDaAta({ versao: "2" })).toBe(2);
    for (const torto of ["0", "-1", "1.5", "dois", ""]) {
      expect(lerVersaoDaAta({ versao: torto })).toBeNull();
    }
    expect(lerVersaoDaAta({})).toBeNull();
  });

  it("monta com e sem versão", () => {
    expect(enderecoDaAta("abc")).toBe("/atas/abc");
    expect(enderecoDaAta("abc", 2)).toBe("/atas/abc?versao=2");
    expect(enderecoDaAta("abc", 0)).toBe("/atas/abc");
  });
});
