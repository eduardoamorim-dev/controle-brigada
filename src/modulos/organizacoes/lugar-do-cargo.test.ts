import { describe, expect, it } from "vitest";
import {
  contem,
  type Lugar,
  soOsQuePossoDar,
  vejoCargoEm,
} from "./lugar-do-cargo";
import type { Permissao } from "./permissoes";
import type { Ator } from "./pode";

const empresa = { unidadeId: null, edificacaoId: null };
const sede = { unidadeId: "u1", edificacaoId: null };
const bloco = { unidadeId: "u1", edificacaoId: "e1" };
const anexo = { unidadeId: "u1", edificacaoId: "e2" };
const filial = { unidadeId: "u2", edificacaoId: null };

const quem = (permissao: Permissao, lugar: Lugar) =>
  ({ concessoes: [{ permissao, ...lugar }] }) as unknown as Ator;

describe("lugar do cargo", () => {
  it("um lugar contém ele mesmo e os de dentro", () => {
    expect(contem(empresa, bloco)).toBe(true);
    expect(contem(sede, bloco)).toBe(true);
    expect(contem(bloco, sede)).toBe(false);
    expect(contem(bloco, anexo)).toBe(false);
    expect(contem(sede, filial)).toBe(false);
  });

  it("de um prédio se vê o que vale nele, inclusive o que é de cima", () => {
    const eu = quem("brigada.ver", bloco);
    const vistos = [empresa, sede, bloco, anexo, filial].map((l) =>
      vejoCargoEm(eu, l),
    );
    expect(vistos).toEqual([true, true, true, false, false]);
  });

  it("de uma unidade se veem os prédios dela, e não a outra unidade", () => {
    const eu = quem("empresa.atribuir", sede);
    expect(vejoCargoEm(eu, anexo)).toBe(true);
    expect(vejoCargoEm(eu, filial)).toBe(false);
  });

  it("só quem não alcança a empresa inteira fica com os cargos que dá", () => {
    expect(soOsQuePossoDar(quem("empresa.atribuir", bloco))).toBe(true);
    expect(soOsQuePossoDar(quem("empresa.atribuir", empresa))).toBe(false);
    expect(soOsQuePossoDar(quem("brigada.cadastrar", empresa))).toBe(false);
  });
});
