import { describe, expect, it } from "vitest";
import { rolagemPorPerto, rolagemQueMostraOCampo } from "./campo-a-vista";

describe("o primeiro campo à vista ao abrir", () => {
  it("campo que já cabe na tela: a página fica no começo", () => {
    expect(
      rolagemQueMostraOCampo({
        topo: 300,
        pe: 400,
        alturaDaTela: 640,
        folga: 16,
      }),
    ).toBe(0);
  });

  it("campo abaixo do pé: desce só o que falta, com a folga", () => {
    // O pé do campo em 767 numa tela de 640: faltam 127, mais a folga.
    expect(
      rolagemQueMostraOCampo({
        topo: 638,
        pe: 767,
        alturaDaTela: 640,
        folga: 26,
      }),
    ).toBe(153);
  });

  it("o que vem antes do campo fica à vista o máximo possível", () => {
    // Um aviso de 170 logo acima do campo (de 440 a 610) continua inteiro:
    // a página desce 153 e ele passa a começar em 287.
    const desce = rolagemQueMostraOCampo({
      topo: 638,
      pe: 767,
      alturaDaTela: 640,
      folga: 26,
    });
    expect(440 - desce).toBeGreaterThan(0);
  });

  it("campo mais alto que a tela: o nome dele não sai por cima", () => {
    expect(
      rolagemQueMostraOCampo({
        topo: 500,
        pe: 1300,
        alturaDaTela: 640,
        folga: 16,
      }),
    ).toBe(484);
  });
});

describe("o campo recusado à vista, andando só o que falta", () => {
  const tela = { alturaDaTela: 640, folga: 26 };

  it("campo inteiro à vista: a página não mexe", () => {
    expect(rolagemPorPerto({ topo: 200, pe: 330, ...tela })).toBe(0);
  });

  it("o nome do campo acima da tela: sobe até ele aparecer, com a folga", () => {
    // O nome 40 px acima da tela, a caixa à vista.
    expect(rolagemPorPerto({ topo: -40, pe: 89, ...tela })).toBe(-66);
  });

  it("a caixa abaixo do pé: desce só o que falta", () => {
    expect(rolagemPorPerto({ topo: 560, pe: 689, ...tela })).toBe(75);
  });

  it("campo mais alto que a tela: fica o nome dele", () => {
    expect(rolagemPorPerto({ topo: 100, pe: 900, ...tela })).toBe(74);
  });
});
