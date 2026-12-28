import { describe, expect, it } from "vitest";
import {
  enderecoDoMural,
  lerEstadoDoMural,
  MURAL_NO_COMECO,
  PAGINA_MAXIMA_DO_MURAL,
} from "./endereco";

const ID = "3f8b2c1a-9d4e-4f6a-8b2c-1a9d4e4f6a8b";

describe("o endereço do mural", () => {
  it("sem nada, é o começo, e o começo não escreve nada", () => {
    expect(lerEstadoDoMural({})).toEqual(MURAL_NO_COMECO);
    expect(enderecoDoMural()).toBe("/mural");
  });

  it("vai e volta", () => {
    const estado = {
      ...MURAL_NO_COMECO,
      aba: "cuido" as const,
      pagina: 2,
      aviso: ID,
      passo: "editar" as const,
    };
    const escrito = enderecoDoMural(estado);
    expect(escrito).toBe(`/mural?aba=cuido&pagina=2&aviso=${ID}&passo=editar`);
    const { searchParams } = new URL(escrito, "http://x");
    expect(lerEstadoDoMural(Object.fromEntries(searchParams))).toEqual(estado);
    expect(enderecoDoMural({ novo: true })).toBe("/mural?novo=1");
    expect(lerEstadoDoMural({ novo: "1" }).novo).toBe(true);
  });

  it("o que não é o valor esperado some, sem erro", () => {
    for (const parametros of [
      { aba: "outra" },
      { pagina: "-1" },
      { pagina: "1e3" },
      { pagina: "0x10" },
      { aviso: "nao-e-id" },
      { passo: "editar" },
      { aviso: "x", passo: "editar" },
      { novo: "sim" },
    ]) {
      expect(lerEstadoDoMural(parametros)).toEqual(MURAL_NO_COMECO);
    }
    expect(lerEstadoDoMural({ aviso: ID, passo: "outro" }).passo).toBeNull();
    expect(lerEstadoDoMural({ aba: ["cuido", "x"] }).aba).toBe("cuido");
    expect(lerEstadoDoMural({ pagina: "999999999" }).pagina).toBe(
      PAGINA_MAXIMA_DO_MURAL,
    );
  });

  it("com aviso e novo juntos, fica o aviso", () => {
    expect(lerEstadoDoMural({ aviso: ID, novo: "1" })).toMatchObject({
      aviso: ID,
      novo: false,
    });
  });
});

describe("enderecoDoMural, com id torto", () => {
  it("cai na lista, sem levar o que veio", () => {
    for (const torto of ["<script>", "../x?y=1", "torto", "//x"]) {
      expect(enderecoDoMural({ aviso: torto }), torto).toBe("/mural");
      expect(enderecoDoMural({ aviso: torto, passo: "editar" }), torto).toBe(
        "/mural",
      );
    }
  });
});
