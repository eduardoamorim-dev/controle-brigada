import { describe, expect, it } from "vitest";
import { criarVez } from "./vez";

describe("a vez da seleção", () => {
  it("vale até alguém mexer", () => {
    const vez = criarVez();
    const vale = vez.nova();
    expect(vale()).toBe(true);
    vez.anular();
    expect(vale()).toBe(false);
  });

  it("um pedido novo derruba o anterior", () => {
    const vez = criarVez();
    const primeiro = vez.nova();
    const segundo = vez.nova();
    expect(primeiro()).toBe(false);
    expect(segundo()).toBe(true);
  });
});
