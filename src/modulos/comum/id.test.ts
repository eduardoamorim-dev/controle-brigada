import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ehId } from "./id";

describe("ehId", () => {
  it("aceita uuid, em qualquer caixa", () => {
    const id = randomUUID();
    expect(ehId(id)).toBe(true);
    expect(ehId(id.toUpperCase())).toBe(true);
  });

  it("recusa o que o banco recusaria", () => {
    for (const torto of [
      "-".repeat(36),
      "a".repeat(36),
      `${randomUUID()}a`,
      randomUUID().replaceAll("-", ""),
      "",
      null,
      undefined,
      1,
    ]) {
      expect(ehId(torto)).toBe(false);
    }
  });
});
