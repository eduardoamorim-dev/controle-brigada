import { describe, expect, it } from "vitest";
import { quandoFoiFeita } from "./hora-da-inspecao";

const recebidaEm = new Date("2026-12-27T18:30:00Z"); // 15:30 em São Paulo
const feitaEm = new Date("2026-12-27T13:05:00Z"); // 10:05 em São Paulo
const soDia = () => "DIA";

describe("quandoFoiFeita", () => {
  it("com sinal: a hora da chegada, do jeito da tela", () => {
    expect(quandoFoiFeita({ recebidaEm }, soDia)).toBe("DIA");
    expect(quandoFoiFeita({ recebidaEm, daFila: false, feitaEm: null })).toBe(
      "27/12/2026, 15:30",
    );
  });

  it("sem sinal, com a hora aceita: a feita, a marca e a recebida", () => {
    expect(quandoFoiFeita({ recebidaEm, daFila: true, feitaEm }, soDia)).toBe(
      "27/12/2026, 10:05 · sem sinal · recebida em 27/12/2026, 15:30",
    );
  });

  it("sem sinal, sem hora aceita: a da chegada, com a marca", () => {
    expect(
      quandoFoiFeita({ recebidaEm, daFila: true, feitaEm: null }, soDia),
    ).toBe("27/12/2026, 15:30 · sem sinal");
  });

  it("aceita data em texto, como vem de algumas leituras", () => {
    expect(
      quandoFoiFeita({
        recebidaEm: recebidaEm.toISOString(),
        daFila: true,
        feitaEm: feitaEm.toISOString(),
      }),
    ).toBe("27/12/2026, 10:05 · sem sinal · recebida em 27/12/2026, 15:30");
  });

  it("hora de feita sem a marca da fila não aparece", () => {
    expect(quandoFoiFeita({ recebidaEm, daFila: false, feitaEm }, soDia)).toBe(
      "DIA",
    );
  });
});
