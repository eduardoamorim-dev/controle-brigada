import { describe, expect, it } from "vitest";
import {
  enderecoDeTreinamentos,
  enderecoNovoDosTipos,
  enderecoNovoDosVencimentos,
  lerEstadoDeTreinamentos,
  PAGINA_MAXIMA_DE_TREINAMENTOS,
  TREINAMENTOS_NO_COMECO,
} from "./endereco";

const ID = "3f8b2c1a-9d4e-4f6a-8b2c-1a9d4e4f6a8b";

const deVolta = (endereco: string) =>
  lerEstadoDeTreinamentos(
    Object.fromEntries(new URL(endereco, "http://x").searchParams),
  );

describe("o endereço dos treinamentos", () => {
  it("sem nada, é o começo, e o começo não escreve nada", () => {
    expect(lerEstadoDeTreinamentos({})).toEqual(TREINAMENTOS_NO_COMECO);
    expect(enderecoDeTreinamentos()).toBe("/treinamentos");
  });

  it("vai e volta, nas duas abas", () => {
    const turmas = {
      ...TREINAMENTOS_NO_COMECO,
      tipo: ID,
      situacao: "fechado" as const,
      meus: true,
      pagina: 2,
      tipos: true,
    };
    const escrito = enderecoDeTreinamentos(turmas);
    expect(escrito).toBe(
      `/treinamentos?tipo=${ID}&situacao=fechado&meus=1&pagina=2&tipos=1`,
    );
    expect(deVolta(escrito)).toEqual(turmas);
    for (const lugar of [`u:${ID}`, `e:${ID}`]) {
      const vence = {
        ...TREINAMENTOS_NO_COMECO,
        aba: "vencimentos" as const,
        lugar,
      };
      expect(deVolta(enderecoDeTreinamentos(vence))).toEqual(vence);
    }
  });

  it("o que não é o valor esperado some, sem erro", () => {
    for (const parametros of [
      { aba: "turmas" },
      { tipo: "nao-e-id" },
      { situacao: "apagado" },
      { meus: "sim" },
      { tipos: "2" },
      { pagina: "-1" },
      { pagina: "1e3" },
      { lugar: ID },
    ]) {
      expect(lerEstadoDeTreinamentos(parametros)).toEqual(
        TREINAMENTOS_NO_COMECO,
      );
    }
    for (const lugar of [`x:${ID}`, "u:torto", `u:${ID}:x`, "e:"]) {
      expect(
        lerEstadoDeTreinamentos({ aba: "vencimentos", lugar }).lugar,
      ).toBeNull();
    }
    expect(lerEstadoDeTreinamentos({ pagina: "999999999" }).pagina).toBe(
      PAGINA_MAXIMA_DE_TREINAMENTOS,
    );
    expect(
      lerEstadoDeTreinamentos({ situacao: ["aberto", "fechado"] }).situacao,
    ).toBe("aberto");
  });

  it("cada chave só vale na sua aba", () => {
    expect(
      lerEstadoDeTreinamentos({
        aba: "vencimentos",
        tipo: ID,
        situacao: "aberto",
        meus: "1",
        pagina: "3",
        tipos: "1",
      }),
    ).toEqual({ ...TREINAMENTOS_NO_COMECO, aba: "vencimentos" });
    expect(lerEstadoDeTreinamentos({ lugar: `u:${ID}` }).lugar).toBeNull();
  });

  it("os endereços antigos desviam", () => {
    expect(enderecoNovoDosTipos()).toBe("/treinamentos?tipos=1");
    expect(enderecoNovoDosVencimentos()).toBe("/treinamentos?aba=vencimentos");
    expect(enderecoNovoDosVencimentos({ lugar: `e:${ID}` })).toBe(
      `/treinamentos?aba=vencimentos&lugar=${encodeURIComponent(`e:${ID}`)}`,
    );
    expect(enderecoNovoDosVencimentos({ lugar: "torto" })).toBe(
      "/treinamentos?aba=vencimentos",
    );
  });
});
