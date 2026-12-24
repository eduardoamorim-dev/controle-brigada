import { describe, expect, it } from "vitest";
import type { Item } from "@/modulos/rondas/checklists";
import { marcadosDe, mudancas } from "./nomes";

const item = (id: string, muda: Partial<Item> = {}): Item => ({
  id,
  pergunta: `Pergunta ${id}`,
  comoVerificar: "",
  problema: "Problema",
  critico: false,
  vale: [],
  ...muda,
});

describe("mudancas", () => {
  it("nada muda em listas iguais", () => {
    expect(mudancas([item("a")], [item("a")]).lista).toEqual([]);
  });

  it("aponta o que entra, sai, muda e a ordem", () => {
    const antes = [item("a", { critico: true }), item("b"), item("c")];
    const depois = [item("c"), item("b", { critico: true }), item("d")];
    const { lista, criticosQueSaem } = mudancas(antes, depois);
    expect(lista.map((m) => m.id)).toEqual(["b", "d", "a", "ordem"]);
    expect(criticosQueSaem).toEqual(["Pergunta a"]);
  });
});

describe("marcadosDe", () => {
  it("troca o 'menos' pelos que sobram", () => {
    const semCo2 = item("a", { vale: [{ campo: "agente", fora: ["co2"] }] });
    const marcados = marcadosDe(semCo2, "extintor", "agente");
    expect(marcados).not.toContain("co2");
    expect(marcados).toContain("agua");
  });
});
