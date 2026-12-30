import { afterEach, describe, expect, it } from "vitest";
import type { PacoteDoPavimento } from "@/modulos/rondas/pacote";
import { comoInspecionado, deOutraConta, temGuarda } from "./guarda";

describe("equipamento já enviado sai do que o pacote oferece", () => {
  const pacote = {
    ronda: { id: "r1" },
    equipamentos: [
      { id: "a", jaInspecionado: false },
      { id: "b", jaInspecionado: false },
    ],
  } as unknown as PacoteDoPavimento;

  it("marca só o equipamento enviado, sem mexer no original", () => {
    const novo = comoInspecionado(pacote, "r1", "a");
    expect(novo?.equipamentos.map((e) => e.jaInspecionado)).toEqual([
      true,
      false,
    ]);
    expect(pacote.equipamentos[0].jaInspecionado).toBe(false);
  });

  it("outra ronda, outro equipamento ou já marcado: nada a gravar", () => {
    expect(comoInspecionado(pacote, "r2", "a")).toBeUndefined();
    expect(comoInspecionado(pacote, "r1", "z")).toBeUndefined();
    const marcado = comoInspecionado(pacote, "r1", "a") as PacoteDoPavimento;
    expect(comoInspecionado(marcado, "r1", "a")).toBeUndefined();
  });
});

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
