import { beforeEach, describe, expect, it, vi } from "vitest";

// A sessão e o desvio do Next são trocados por dublês que anotam a ordem das
// chamadas; o endereço novo é o de verdade, do tradutor do módulo.
const chamadas: string[] = [];
const sessao = vi.hoisted(() => ({ entrou: true }));

vi.mock("@/modulos/identidade/sessao", () => ({
  exigirContexto: async () => {
    chamadas.push("sessao");
    // Sem sessão, o de verdade desvia para a entrada: nada depois dele roda.
    if (!sessao.entrou) throw new Error("para a entrada");
    return { ator: {} };
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (para: string) => {
    chamadas.push(para);
    throw new Error("desvio");
  },
}));

import { irParaAAba } from "./desvio-da-aba";

describe("os endereços antigos de Programação e Checklists viram aba", () => {
  beforeEach(() => {
    chamadas.length = 0;
    sessao.entrou = true;
  });

  it("a sessão vem antes do desvio, e cada um cai na sua aba", async () => {
    await expect(irParaAAba("programacao")).rejects.toThrow("desvio");
    expect(chamadas).toEqual(["sessao", "/rondas?aba=programacao"]);
    chamadas.length = 0;
    await expect(irParaAAba("checklists")).rejects.toThrow("desvio");
    expect(chamadas).toEqual(["sessao", "/rondas?aba=checklists"]);
  });

  it("sem sessão não há desvio para a aba: só a entrada", async () => {
    sessao.entrou = false;
    await expect(irParaAAba("checklists")).rejects.toThrow("para a entrada");
    expect(chamadas).toEqual(["sessao"]);
  });
});
