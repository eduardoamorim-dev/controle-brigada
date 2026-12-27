import { describe, expect, it } from "vitest";
import { lerEstadoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { enderecoDaFichaPelaEtiqueta } from "./endereco-da-ficha";

const ID = "0190a0a0-0000-7000-8000-000000000001";
const QR = "Ab3_dE-6gH9jK2mN";

describe("enderecoDaFichaPelaEtiqueta", () => {
  it("é a lista com o equipamento aberto e o código da etiqueta", () => {
    expect(enderecoDaFichaPelaEtiqueta(ID, QR)).toBe(
      `/equipamentos?item=${ID}&etiqueta=${QR}`,
    );
  });

  it("é uma página final: não passa pelo endereço antigo da ficha", () => {
    const endereco = enderecoDaFichaPelaEtiqueta(ID, QR);
    expect(endereco.startsWith("/equipamentos?")).toBe(true);
    expect(endereco).not.toMatch(/^\/equipamentos\/[^?]/);
    expect(endereco.startsWith("/q/")).toBe(false);
  });

  it("a lista lê de volta o mesmo equipamento", () => {
    const busca = new URL(enderecoDaFichaPelaEtiqueta(ID, QR), "http://x")
      .searchParams;
    expect(lerEstadoDaLista(Object.fromEntries(busca)).item).toBe(ID);
    expect(busca.get("etiqueta")).toBe(QR);
  });

  it("o que não é código de QR não entra no endereço", () => {
    for (const torto of [undefined, null, "", "curto", `${QR}&x=1`, "a b"]) {
      expect(enderecoDaFichaPelaEtiqueta(ID, torto)).toBe(
        `/equipamentos?item=${ID}`,
      );
    }
  });
});
