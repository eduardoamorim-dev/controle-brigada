import { describe, expect, it } from "vitest";
import { listaDeNomes, quantidades } from "./afetados";

describe("quem é afetado ao mudar o prédio de unidade", () => {
  it("mostra no máximo cinco nomes", () => {
    expect(listaDeNomes(["João", "Carlos"])).toBe("João e Carlos");
    expect(listaDeNomes(["A", "B", "C", "D", "E"])).toBe("A, B, C, D e E");
    expect(listaDeNomes("ABCDEFGHIJKL".split(""))).toBe(
      "A, B, C, D, E e mais 7",
    );
  });

  it("mostra só as quantidades quando não há nomes", () => {
    expect(quantidades(2, 1)).toBe("2 pessoas perdem acesso e 1 ganha.");
    expect(quantidades(1, 0)).toBe("1 pessoa perde acesso.");
    expect(quantidades(0, 3)).toBe("3 pessoas ganham acesso.");
  });
});
