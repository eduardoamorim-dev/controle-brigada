import { describe, expect, it } from "vitest";
import { fraseDaVirada } from "./frase-da-virada";

describe("a frase da virada do mês", () => {
  it("diz cada conta com o seu nome", () => {
    expect(fraseDaVirada({ criadas: 1, recuperadas: 2, fechadas: 3 })).toBe(
      "rondas do mês abertas: 1; de meses parados, criadas já fechadas: 2; que estavam abertas, fechadas: 3",
    );
  });

  // Quem só recuperou meses também aparece.
  it.each([
    "criadas",
    "recuperadas",
    "fechadas",
  ] as const)("escreve a linha quando só há %s", (conta) => {
    const nada = { criadas: 0, recuperadas: 0, fechadas: 0 };
    expect(fraseDaVirada({ ...nada, [conta]: 1 })).not.toBeNull();
  });

  it("sem nada feito, nenhuma linha", () => {
    expect(
      fraseDaVirada({ criadas: 0, recuperadas: 0, fechadas: 0 }),
    ).toBeNull();
  });
});
