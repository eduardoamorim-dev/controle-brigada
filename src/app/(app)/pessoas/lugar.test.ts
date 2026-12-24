import { describe, expect, it } from "vitest";
import { avisosDoLugar, EMPRESA, lugarEfetivo } from "./lugar";
import type { CargoDaTela } from "./tipos";

const lugares = {
  empresaInteira: false,
  unidades: [
    {
      id: "u",
      nome: "Matriz",
      posso: true,
      edificacoes: [
        { id: "a", nome: "Bloco A" },
        { id: "b", nome: "Bloco B" },
      ],
    },
  ],
};

const cargo = (ondePosso: CargoDaTela["ondePosso"]): CargoDaTela => ({
  id: "c",
  nome: "Brigadista",
  descricao: null,
  master: false,
  daCargos: false,
  posso: ondePosso.empresa,
  ondePosso,
  soNaEmpresa: [],
  naoEmEdificacao: [],
});

// Vazio trava o envio. Nenhum destes casos pode virar "empresa inteira", que o
// servidor entenderia como escolha da pessoa.
describe("lugar do cargo em quem adiciona ou convida", () => {
  it("fica sem escolha quando o cargo não vale na empresa inteira", () => {
    const semEmpresa = cargo({
      empresa: false,
      unidades: ["u"],
      edificacoes: ["a", "b"],
    });
    expect(lugarEfetivo(semEmpresa, lugares, "")).toEqual({
      mostra: true,
      chave: "",
    });
  });

  it("volta a ficar sem escolha quando o cargo novo não cabe no lugar", () => {
    const soNoBlocoB = cargo({
      empresa: false,
      unidades: [],
      edificacoes: ["b"],
    });
    expect(
      lugarEfetivo(soNoBlocoB, lugares, "edificacao:a", {
        inicial: "edificacao:a",
        semprePergunta: true,
      }),
    ).toEqual({ mostra: true, chave: "" });
  });

  it("vem com a empresa inteira para quem pode dar ali", () => {
    const todo = cargo({
      empresa: true,
      unidades: ["u"],
      edificacoes: ["a", "b"],
    });
    expect(lugarEfetivo(todo, lugares, "").chave).toBe(EMPRESA);
  });
});

describe("aviso do que o cargo perde fora da empresa inteira", () => {
  const planeja: CargoDaTela = {
    ...cargo({ empresa: true, unidades: ["u"], edificacoes: ["a"] }),
    naoEmEdificacao: ["rondas.planejar"],
  };
  const frase =
    "Só vale na unidade toda ou na empresa inteira: planejar as rondas.";

  it("avisa no prédio e não na unidade toda", () => {
    expect(avisosDoLugar(planeja, ["edificacao:a"], [], lugares)).toEqual([
      frase,
    ]);
    expect(avisosDoLugar(planeja, ["unidade:u"], ["unidade:u"])).toEqual([]);
    expect(avisosDoLugar(planeja, [EMPRESA])).toEqual([]);
  });
});
