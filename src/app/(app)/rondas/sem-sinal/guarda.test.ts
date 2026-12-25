import { describe, expect, it } from "vitest";
import { deOutraConta } from "./guarda";

describe("pacote de outra conta", () => {
  it("o da própria conta fica", () => {
    expect(deOutraConta({ chaveLocal: "a" }, "a")).toBe(false);
  });

  it("o de outra conta, ou sem dono legível, sai", () => {
    expect(deOutraConta({ chaveLocal: "b" }, "a")).toBe(true);
    for (const ruim of [null, undefined, {}, { chaveLocal: 1 }, "a"]) {
      expect(deOutraConta(ruim, "a")).toBe(true);
    }
  });
});
