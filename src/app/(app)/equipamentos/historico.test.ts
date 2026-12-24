import { describe, expect, it } from "vitest";
import { frasesDoEvento } from "./historico";
import { textoDoPrazo } from "./textos";

describe("histórico do equipamento", () => {
  it("diz o serviço, quando e por quem", () => {
    expect(
      frasesDoEvento("servico", {
        empresa: "Extintores Minas",
        servicos: [{ prazo: "recarga", feitoEm: "2026-03-10" }],
      }),
    ).toEqual(["Recarga feita em 10/03/2026, por Extintores Minas."]);
  });

  it("mostra o lugar como era no dia", () => {
    const de = { edificacao: "Prédio", caminho: ["Térreo"] };
    const para = { edificacao: "Prédio", caminho: ["1º andar", "Copa"] };
    expect(frasesDoEvento("movido", { de, para })).toEqual([
      "Movido de Prédio › Térreo para Prédio › 1º andar › Copa.",
    ]);
  });

  it("não quebra com o que não conhece", () => {
    expect(frasesDoEvento("outra_coisa", null)).toEqual(["Alterado."]);
  });
});

describe("etiqueta de prazo", () => {
  it("diz só o tempo", () => {
    expect(textoDoPrazo("vencido", -12)).toBe("Vencido há 12 dias");
    expect(textoDoPrazo("vencido", -1)).toBe("Vencido há 1 dia");
    expect(textoDoPrazo("breve", 0)).toBe("Vence hoje");
    expect(textoDoPrazo("breve", 1)).toBe("Vence amanhã");
    expect(textoDoPrazo("sem_data", null)).toBe("Sem data");
  });
});
