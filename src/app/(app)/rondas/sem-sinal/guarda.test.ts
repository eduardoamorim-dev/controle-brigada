import { afterEach, describe, expect, it } from "vitest";
import { deOutraConta, temGuarda } from "./guarda";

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

describe("o aparelho tem onde guardar?", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "indexedDB");
  });

  it("navegador que proíbe até olhar responde que não, sem estourar", () => {
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      get: () => {
        throw new Error("SecurityError");
      },
    });
    expect(temGuarda()).toBe(false);
  });

  it("sem IndexedDB, não; com ele, sim", () => {
    expect(temGuarda()).toBe(false);
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {},
    });
    expect(temGuarda()).toBe(true);
  });
});
