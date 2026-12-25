import { describe, expect, it, vi } from "vitest";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { semCair } from "./sem-rede";

vi.mock("next/navigation", () => ({
  unstable_isUnrecognizedActionError: () => false,
  unstable_rethrow: (erro: unknown) => {
    if (erro instanceof Error && erro.message === "NEXT_REDIRECT") throw erro;
  },
}));

const FRASE = "A empresa está suspensa.";

describe("a recusa de empresa suspensa num formulário", () => {
  it("vinda num campo que a tela não tem, vira o erro geral", async () => {
    const resposta = await semCair<EstadoDoFormulario>(async () => ({
      campos: { empresa_suspensa: FRASE },
      valores: { nome: "x" },
    }));
    expect(resposta.erro).toBe(FRASE);
    // O resto da resposta fica: o que a pessoa digitou não se perde.
    expect(resposta.valores).toEqual({ nome: "x" });
  });

  it("as outras respostas passam como vieram", async () => {
    for (const vinda of [
      {},
      { aviso: "salvo" },
      { erro: "outro" },
      { campos: { nome: "Escreva o nome." } },
    ]) {
      expect(await semCair<EstadoDoFormulario>(async () => vinda)).toBe(vinda);
    }
    expect(await semCair(async () => undefined as never)).toBeUndefined();
  });

  it("o desvio para a tela de suspensa segue adiante, não vira erro", async () => {
    await expect(
      semCair(async () => {
        throw new Error("NEXT_REDIRECT");
      }),
    ).rejects.toThrow("NEXT_REDIRECT");
  });
});
