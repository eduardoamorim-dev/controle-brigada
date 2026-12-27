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

import { irParaAAba, irParaAJanela } from "./desvio-da-aba";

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

  const RONDA = "11111111-1111-4111-8111-111111111111";
  const OUTRO = "22222222-2222-4222-8222-222222222222";

  it("os endereços que viraram janela: a sessão antes, e a janela no endereço", async () => {
    await expect(irParaAJanela({ de: "planejar" })).rejects.toThrow("desvio");
    await expect(irParaAJanela({ de: "mudar", id: OUTRO })).rejects.toThrow(
      "desvio",
    );
    await expect(
      irParaAJanela(
        { de: "distribuir", rondaId: RONDA },
        { mostrar: "feitos", pavimento: "todos", pagina: "2" },
      ),
    ).rejects.toThrow("desvio");
    await expect(
      irParaAJanela({ de: "inspecao", rondaId: RONDA, inspecaoId: OUTRO }),
    ).rejects.toThrow("desvio");
    expect(chamadas).toEqual([
      "sessao",
      "/rondas?aba=programacao&planejar=1",
      "sessao",
      `/rondas?aba=programacao&mudar=${OUTRO}`,
      "sessao",
      `/rondas/${RONDA}?mostrar=feitos&pavimento=todos&pagina=2&distribuir=1`,
      "sessao",
      `/rondas/${RONDA}?inspecao=${OUTRO}`,
    ]);
  });

  it("id torto no endereço antigo não vira pedaço do novo", async () => {
    await expect(
      irParaAJanela({ de: "mudar", id: "x&planejar=1" }),
    ).rejects.toThrow("desvio");
    await expect(
      irParaAJanela({
        de: "inspecao",
        rondaId: "../painel",
        inspecaoId: OUTRO,
      }),
    ).rejects.toThrow("desvio");
    expect(chamadas).toEqual([
      "sessao",
      "/rondas?aba=programacao",
      "sessao",
      "/rondas",
    ]);
  });

  it("sem sessão não há desvio para a janela: só a entrada", async () => {
    sessao.entrou = false;
    await expect(irParaAJanela({ de: "planejar" })).rejects.toThrow(
      "para a entrada",
    );
    expect(chamadas).toEqual(["sessao"]);
  });
});
