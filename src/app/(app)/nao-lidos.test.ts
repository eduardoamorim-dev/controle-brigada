import { describe, expect, it } from "vitest";
import { naoLidos } from "./nao-lidos";

describe("naoLidos", () => {
  it("um só fica no singular", () => {
    expect(naoLidos(1)).toBe("1 não lido");
  });

  it("dois ou mais ficam no plural", () => {
    expect(naoLidos(2)).toBe("2 não lidos");
    expect(naoLidos(12)).toBe("12 não lidos");
  });
});
