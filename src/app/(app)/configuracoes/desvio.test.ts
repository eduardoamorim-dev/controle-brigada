import { beforeEach, describe, expect, it, vi } from "vitest";

// O desvio dos endereços antigos: a sessão primeiro, depois o endereço novo.

const ordem: string[] = [];

vi.mock("@/modulos/identidade/sessao", () => ({
  exigirContexto: vi.fn(async () => {
    ordem.push("sessao");
    return { ator: {} };
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((para: string) => {
    ordem.push(`redirect:${para}`);
    throw new Error("NEXT_REDIRECT");
  }),
}));

import {
  enderecoNovoDaAuditoria,
  enderecoNovoDoCargo,
  enderecoNovoDoCargoNovo,
  enderecoNovoDosCargos,
  enderecoNovoDosDados,
} from "@/modulos/organizacoes/endereco-de-configuracoes";
import { irParaConfiguracoes } from "./desvio";

const ID = "0190a0a0-0000-7000-8000-000000000001";

const desviar = async (novo: () => string | Promise<string>) => {
  await expect(irParaConfiguracoes(novo)).rejects.toThrow("NEXT_REDIRECT");
  return ordem;
};

describe("irParaConfiguracoes", () => {
  beforeEach(() => {
    ordem.length = 0;
  });

  it("lê a sessão antes de montar o endereço e de desviar", async () => {
    const novo = vi.fn(() => {
      ordem.push("endereco");
      return enderecoNovoDosDados();
    });
    expect(await desviar(novo)).toEqual([
      "sessao",
      "endereco",
      "redirect:/configuracoes",
    ]);
  });

  it("leva cada endereço antigo ao lugar novo", async () => {
    expect(await desviar(enderecoNovoDosCargos)).toContain(
      "redirect:/configuracoes?aba=cargos",
    );
    expect(await desviar(() => enderecoNovoDoCargo(ID))).toContain(
      `redirect:/configuracoes/cargos/${ID}`,
    );
    expect(await desviar(() => enderecoNovoDoCargoNovo({ de: ID }))).toContain(
      `redirect:/configuracoes/cargos/novo?de=${ID}`,
    );
  });

  it("a Auditoria leva os filtros e larga o que vier torto", async () => {
    expect(
      await desviar(() =>
        enderecoNovoDaAuditoria({
          periodo: "7",
          area: "rondas",
          pessoa: "sistema",
          busca: "EXT-014",
          aba: "cargos",
        }),
      ),
    ).toContain(
      "redirect:/configuracoes?aba=auditoria&periodo=7&pessoa=sistema&area=rondas",
    );
  });

  it("id torto não vira pedaço de endereço", async () => {
    expect(await desviar(() => enderecoNovoDoCargo("../painel"))).toContain(
      "redirect:/configuracoes?aba=cargos",
    );
    expect(
      await desviar(() => enderecoNovoDoCargoNovo({ de: "x y" })),
    ).toContain("redirect:/configuracoes/cargos/novo");
  });

  it("sem sessão, nada é montado nem desviado por aqui", async () => {
    const { exigirContexto } = await import("@/modulos/identidade/sessao");
    vi.mocked(exigirContexto).mockRejectedValueOnce(new Error("sem sessão"));
    const novo = vi.fn(enderecoNovoDosDados);
    await expect(irParaConfiguracoes(novo)).rejects.toThrow("sem sessão");
    expect(novo).not.toHaveBeenCalled();
    expect(ordem).toEqual([]);
  });
});
