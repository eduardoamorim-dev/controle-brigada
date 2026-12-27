import { describe, expect, it } from "vitest";
import { tituloDeRondas } from "./nomes-das-abas";

describe("título da página de Rondas", () => {
  it("com uma aba só, é o nome dela", () => {
    expect(tituloDeRondas(["programacao"])).toBe("Programação");
    expect(tituloDeRondas(["checklists"])).toBe("Checklists");
    expect(tituloDeRondas(["rondas"])).toBe("Rondas");
  });

  it("com mais de uma, é Rondas: a faixa diz a aba", () => {
    expect(tituloDeRondas(["programacao", "checklists"])).toBe("Rondas");
    expect(tituloDeRondas(["rondas", "programacao", "checklists"])).toBe(
      "Rondas",
    );
  });
});
