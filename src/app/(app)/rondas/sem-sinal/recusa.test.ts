import { describe, expect, it } from "vitest";
import { destinoDaRecusa, fraseDaSuspensa } from "./recusa";

const dia = (iso: string) => iso.slice(0, 10);

describe("o destino de cada recusa da fila", () => {
  it("empresa suspensa PAUSA, não marca a inspeção como recusada", () => {
    expect(destinoDaRecusa("empresa_suspensa")).toBe("suspensa");
  });

  it("sessão vencida e outra conta continuam pausando", () => {
    expect(destinoDaRecusa("sessao_vencida")).toBe("sessao");
    expect(destinoDaRecusa("outra_conta")).toBe("outra");
  });

  it("as demais ficam marcadas para a pessoa decidir", () => {
    for (const r of ["ja_inspecionado", "ronda_fechada", "recusada"] as const) {
      expect(destinoDaRecusa(r)).toBe("marcar");
    }
  });
});

describe("a frase da fila parada por suspensão", () => {
  it("usa a data do que vence primeiro", () => {
    expect(
      fraseDaSuspensa(
        [
          { filaAte: "2026-12-31T03:00:00.000Z" },
          { filaAte: "2026-12-28T03:00:00.000Z" },
        ],
        dia,
      ),
    ).toBe(
      "A empresa está suspensa. O que está guardado aqui vale até 2026-12-28. Recarregue a página para tentar de novo.",
    );
  });

  it("sem data legível, não inventa uma", () => {
    for (const itens of [[], [{ filaAte: "x" }]]) {
      expect(fraseDaSuspensa(itens, dia)).toBe(
        "A empresa está suspensa. Recarregue a página para tentar de novo.",
      );
    }
  });
});
