import { describe, expect, it } from "vitest";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  BUSCA_MAXIMA,
  lerBusca,
  padraoDaBusca,
  vejoABrigadaEm,
  veOutrasPessoas,
} from "./regras";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

type Onde = { unidadeId: string | null; edificacaoId: string | null };

const ator = (permissao: string, ...lugares: Onde[]): Ator =>
  ({
    usuarioId: "u",
    membroId: "m",
    organizacaoId: "o",
    concessoes: lugares.map((l) => ({ permissao, ...l })),
  }) as unknown as Ator;

const EMPRESA = { unidadeId: null, edificacaoId: null };
const UNIDADE_1 = { unidadeId: U1, edificacaoId: null };
const UNIDADE_2 = { unidadeId: U2, edificacaoId: null };
const PREDIO_1 = { unidadeId: U1, edificacaoId: P1 };
const PREDIO_2 = { unidadeId: U1, edificacaoId: P2 };
const TODOS = [EMPRESA, UNIDADE_1, UNIDADE_2, PREDIO_1, PREDIO_2];

describe("quem vê os cargos de um lugar", () => {
  const ve = (quem: Ator) => TODOS.map((l) => vejoABrigadaEm(quem, l));

  it("da empresa inteira vê tudo", () => {
    expect(ve(ator("brigada.ver", EMPRESA))).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it("de uma unidade vê a empresa (vale ali), a unidade e os prédios dela", () => {
    expect(ve(ator("brigada.ver", UNIDADE_1))).toEqual([
      true,
      true,
      false,
      true,
      true,
    ]);
  });

  it("de um prédio vê a empresa, a unidade dele e ele; o prédio vizinho, não", () => {
    expect(ve(ator("brigada.ver", PREDIO_1))).toEqual([
      true,
      true,
      false,
      true,
      false,
    ]);
  });

  it("outra permissão não serve, nem na empresa inteira", () => {
    for (const p of ["brigada.atas", "empresa.atribuir", "equipamentos.ver"]) {
      const quem = ator(p, EMPRESA);
      expect(ve(quem)).toEqual([false, false, false, false, false]);
      expect(veOutrasPessoas(quem)).toBe(false);
    }
    expect(veOutrasPessoas(ator("brigada.ver", PREDIO_2))).toBe(true);
  });
});

describe("a busca", () => {
  it("vira texto simples, e curta demais não filtra", () => {
    expect(lerBusca("  Ana\u202e \n Maria\u200b ")).toBe("Ana Maria");
    expect(lerBusca("a")).toBe("");
    expect(lerBusca(" \u200b ")).toBe("");
    expect(lerBusca(undefined)).toBe("");
    expect(lerBusca(["Ana"])).toBe("");
    expect(lerBusca("x".repeat(500))).toHaveLength(BUSCA_MAXIMA);
  });

  it("os curingas de quem digitou valem como letra", () => {
    expect(padraoDaBusca("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });
});
