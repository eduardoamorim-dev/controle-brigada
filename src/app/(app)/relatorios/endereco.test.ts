import { describe, expect, it } from "vitest";
import { RELATORIOS } from "@/modulos/relatorios/tipos";
import { enderecoDeRelatorios, lerRelatorioAberto } from "./endereco";

describe("o endereço de Relatórios", () => {
  it("sem nada, não abre janela nenhuma", () => {
    expect(lerRelatorioAberto({})).toEqual({ aberto: null, torto: false });
    expect(enderecoDeRelatorios()).toBe("/relatorios");
    expect(enderecoDeRelatorios(null)).toBe("/relatorios");
  });

  it("cada relatório vai ao endereço e volta igual", () => {
    for (const qual of RELATORIOS) {
      const endereco = enderecoDeRelatorios(qual);
      const busca = Object.fromEntries(
        new URL(endereco, "http://x").searchParams,
      );
      expect(lerRelatorioAberto(busca)).toEqual({ aberto: qual, torto: false });
    }
  });

  it("o endereço leva só o nome do relatório", () => {
    expect(enderecoDeRelatorios("nao-conformidades")).toBe(
      "/relatorios?relatorio=nao-conformidades",
    );
  });

  it("valor que não é relatório é torto, e não abre nada", () => {
    for (const valor of [
      "",
      "auditoria",
      "Inspecoes",
      "inspecoes ",
      "__proto__",
      "constructor",
      ["inspecoes", "atas"],
      ["inspecoes"],
    ]) {
      expect(lerRelatorioAberto({ relatorio: valor })).toEqual({
        aberto: null,
        torto: true,
      });
    }
  });

  it("outras chaves do endereço não contam", () => {
    expect(
      lerRelatorioAberto({ unidadeId: "u1", de: "2026-01-01", aba: "x" }),
    ).toEqual({ aberto: null, torto: false });
  });
});
