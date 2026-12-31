import { describe, expect, it } from "vitest";
import {
  continuaParada,
  desenhouOEsperado,
  larguraDoLaco,
  type Medida,
} from "./use-largura";

const semBarra: Medida = { janela: "1366x770", barra: 0, largura: 1036 };
const comBarra: Medida = { janela: "1366x770", barra: 15, largura: 1021 };

describe("o laço com a barra de rolagem", () => {
  it("para na menor largura quando a barra entra e sai, nos dois sentidos", () => {
    expect(larguraDoLaco([semBarra, comBarra], semBarra)).toBe(1021);
    expect(larguraDoLaco([comBarra, semBarra], comBarra)).toBe(1021);
  });

  it("não para sem as duas medidas anteriores", () => {
    expect(larguraDoLaco([], semBarra)).toBeNull();
    expect(larguraDoLaco([comBarra], semBarra)).toBeNull();
  });

  it("não confunde o menu lateral, que muda a largura sem tocar na barra", () => {
    const comMenu = { ...comBarra, largura: 1021 };
    const semMenu = { ...comBarra, largura: 1221 };
    expect(larguraDoLaco([comMenu, semMenu], comMenu)).toBeNull();
  });

  it("não confunde a janela que mudou e voltou", () => {
    const outra = { ...comBarra, janela: "1366x600" };
    expect(larguraDoLaco([semBarra, outra], semBarra)).toBeNull();
  });
});

describe("a parada no laço", () => {
  const parou = { janela: "1366x770", menor: 1021, barra: 15, esperada: 500 };
  const no = (altura: number, topo = 200) => ({ altura, topo });
  const assentou = { ...parou, em: { ...semBarra, ...no(500) } };
  const outraJanela = { ...semBarra, janela: "1600x900" };

  it("antes de assentar, segura o que a própria parada muda", () => {
    expect(continuaParada(parou, comBarra, no(300))).toBe(true);
    expect(continuaParada(parou, semBarra, no(500))).toBe(true);
  });

  it("antes de assentar, solta se a janela mudou", () => {
    expect(continuaParada(parou, outraJanela, no(500))).toBe(false);
  });

  it("antes de assentar, solta se o menu lateral mudou a largura", () => {
    const menuRecolhido = { ...semBarra, largura: 1236 };
    const menuAberto = { ...semBarra, largura: 836 };
    expect(continuaParada(parou, menuRecolhido, no(500))).toBe(false);
    expect(continuaParada(parou, menuAberto, no(500))).toBe(false);
  });

  it("não assenta numa altura que o laço não anunciou", () => {
    expect(desenhouOEsperado(parou, 500)).toBe(true);
    expect(desenhouOEsperado(parou, 501)).toBe(true);
    expect(desenhouOEsperado(parou, 420)).toBe(false);
  });

  it("assenta sem comparar quando não há altura anunciada", () => {
    const semHistoria = { ...parou, esperada: undefined };
    expect(desenhouOEsperado(semHistoria, 420)).toBe(true);
  });

  it("assentada, segura enquanto nada muda", () => {
    expect(continuaParada(assentou, semBarra, no(500))).toBe(true);
    expect(continuaParada(assentou, semBarra, no(500, 200.4))).toBe(true);
  });

  it("assentada, solta se a altura ou a janela mudam", () => {
    expect(continuaParada(assentou, semBarra, no(420))).toBe(false);
    expect(continuaParada(assentou, outraJanela, no(500))).toBe(false);
  });

  it("assentada, solta se algo some antes da caixa", () => {
    expect(continuaParada(assentou, semBarra, no(500, 140))).toBe(false);
  });
});
