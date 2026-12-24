import { describe, expect, it } from "vitest";
import { marcar, quantosTem, servicosDe } from "./servico";

const extintor = (agente: string) => ({
  tipo: "extintor" as const,
  atributos: { agente },
});

describe("registrar serviço", () => {
  const itens = [extintor("po_abc"), extintor("co2")];

  it("oferece o que algum deles tem", () => {
    expect(servicosDe(itens)).toEqual([
      "recarga",
      "teste_hidrostatico",
      "inspecao_co2",
    ]);
    expect(servicosDe([extintor("po_abc")])).toEqual([
      "recarga",
      "teste_hidrostatico",
    ]);
    expect(quantosTem(itens, "inspecao_co2")).toBe(1);
  });

  it("marca junto o serviço menor, e desmarca um só", () => {
    const todos = servicosDe(itens);
    expect(marcar([], "teste_hidrostatico", true, todos)).toEqual(todos);
    expect(marcar(todos, "recarga", false, todos)).toEqual([
      "teste_hidrostatico",
      "inspecao_co2",
    ]);
    // Sem CO₂ entre os escolhidos, não marca o que não existe.
    expect(marcar([], "recarga", true, ["recarga"])).toEqual(["recarga"]);
  });
});
