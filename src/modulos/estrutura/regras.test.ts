import { describe, expect, it, vi } from "vitest";
import { lerLote, lerNomeDoLocal } from "./regras";

vi.mock("server-only", () => ({}));

describe("lerLote", () => {
  it("recusa 100 mil linhas sem examinar uma por uma", () => {
    const linhas = Array.from({ length: 100_000 }, (_, i) => `${i}`);
    const antes = performance.now();
    expect(() => lerLote(linhas, 100, "nomes")).toThrow("no máximo 100");
    // Examinando cada linha levava mais de 6 s.
    expect(performance.now() - antes).toBeLessThan(1000);
  });

  it("linha vazia não conta para o máximo", () => {
    expect(lerLote(["A", "", "  ", "B"], 2, "nomes")).toEqual(["A", "B"]);
  });

  it("junta espaços, mas tabulação continua recusada", () => {
    expect(lerNomeDoLocal("Sala \u00a0 1")).toBe("Sala 1");
    expect(() => lerNomeDoLocal("Sala\t1")).toThrow("1 a 80");
  });
});
