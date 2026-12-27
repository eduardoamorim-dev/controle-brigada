import { describe, expect, it } from "vitest";
import type { NoLocal } from "@/modulos/estrutura/consulta";
import { chaveDoNome, gerarAndares, lerNumero } from "./andares";
import { destinos, lugares } from "./arvore";

describe("gerarAndares", () => {
  it("vai de baixo para cima, com subsolos e cobertura", () => {
    const nomes = gerarAndares({
      acima: 2,
      subsolos: 2,
      cobertura: true,
      estilo: "andar",
    }).map((a) => a.nome);
    expect(nomes).toEqual([
      "2º subsolo",
      "1º subsolo",
      "Térreo",
      "1º andar",
      "2º andar",
      "Cobertura",
    ]);
  });

  it("um prédio de 10 pavimentos é o térreo e mais 9", () => {
    const dados = { subsolos: 0, cobertura: false, estilo: "piso" } as const;
    const andares = gerarAndares({ ...dados, acima: 9 });
    expect(andares).toHaveLength(10);
    expect(andares.at(-1)).toEqual({ chave: "a9", nome: "Piso 9" });
  });

  it("compara nomes sem acento nem maiúscula", () => {
    expect(chaveDoNome(" TERREO ")).toBe(chaveDoNome("Térreo"));
  });

  it("só aceita número inteiro dentro do limite", () => {
    expect(lerNumero("9", 60)).toBe(9);
    for (const ruim of ["", "-1", "1.5", "61", "nove"]) {
      expect(lerNumero(ruim, 60)).toBeNull();
    }
  });
});

const no = (id: string, filhos: NoLocal[] = []): NoLocal => ({
  id,
  nome: id,
  tipo: "setor",
  arquivado: false,
  versao: "",
  filhos,
});

describe("destinos", () => {
  // a > b > c > d, e um irmão x > y
  const locais = [no("a", [no("b", [no("c", [no("d")])])]), no("x", [no("y")])];
  const achar = (id: string) => {
    const lugar = lugares(locais).find((l) => l.no.id === id);
    if (!lugar) throw new Error(id);
    return lugar;
  };

  it("tira o atual, ele mesmo, o que está dentro e o que passa de 5 níveis", () => {
    // x leva y junto: em d (nível 4) passaria de cinco.
    expect(destinos(locais, achar("x")).map((d) => d.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(destinos(locais, achar("b")).map((d) => d.id)).toEqual([
      "",
      "x",
      "y",
    ]);
  });
});
