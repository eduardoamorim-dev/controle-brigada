import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limparAparelho, PRAZO_PARA_APAGAR } from "./limpar-aparelho";

const falso = vi.hoisted(() => ({
  ordem: [] as string[],
  guarda: vi.fn(),
  apagar: vi.fn(),
}));
vi.mock("../../(app)/rondas/sem-sinal/guarda", () => ({
  temGuarda: falso.guarda,
  apagarTodosOsPacotes: falso.apagar,
}));
vi.mock("../../(app)/rondas/sem-sinal/marca-do-aparelho", () => ({
  apagarMarca: () => void falso.ordem.push("marca"),
}));

beforeEach(() => {
  falso.ordem.length = 0;
  falso.guarda.mockReturnValue(true);
  falso.apagar.mockReset().mockImplementation(async () => {
    falso.ordem.push("pacotes");
  });
});
afterEach(() => vi.useRealTimers());

describe("o que sai do aparelho antes de encerrar", () => {
  it("a marca primeiro, depois os pacotes", async () => {
    await limparAparelho();
    expect(falso.ordem).toEqual(["marca", "pacotes"]);
  });

  it("aparelho sem guarda: só a marca, sem erro", async () => {
    falso.guarda.mockReturnValue(false);
    await limparAparelho();
    expect(falso.ordem).toEqual(["marca"]);
  });

  it("apagar que dá erro não segura o Sair", async () => {
    falso.apagar.mockRejectedValue(new Error("bloqueado"));
    await expect(limparAparelho()).resolves.toBeUndefined();
    expect(falso.ordem).toEqual(["marca"]);
  });

  it("aparelho que não responde: segue depois do prazo", async () => {
    vi.useFakeTimers();
    falso.apagar.mockReturnValue(new Promise(() => {}));
    let saiu = false;
    void limparAparelho().then(() => {
      saiu = true;
    });
    await vi.advanceTimersByTimeAsync(PRAZO_PARA_APAGAR - 1);
    expect(saiu).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(saiu).toBe(true);
  });
});
