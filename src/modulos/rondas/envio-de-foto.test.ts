import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { enviarFoto } from "./fotos";

// Sem banco: o que se prova é que o envio da foto usa a regra de `comArquivo`.
const { guardar, apagar, naFila } = vi.hoisted(() => ({
  guardar: vi.fn(async () => {}),
  apagar: vi.fn(async () => {}),
  naFila: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/db/cliente", () => ({ comContexto: async () => undefined }));
vi.mock("@/modulos/organizacoes/equipe", () => ({
  contextoDe: (ator: unknown) => ator,
  naFila,
}));
vi.mock("@/modulos/armazenamento/armazenamento", async (original) => ({
  ...(await original<object>()),
  armazenamento: () => ({ guardar, apagar }),
}));

/** Um JPEG mínimo, de 1×1. */
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8,
  1, 1, 0, 0, 63, 0, 0x12, 0xff, 0xd9,
]);

const enviar = () =>
  enviarFoto({ organizacaoId: randomUUID() } as Ator, {
    equipamentoId: randomUUID(),
    dados: JPEG,
    daGaleria: false,
  });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("envio da foto quando a linha falha", () => {
  it("recusa: apaga o arquivo que gravou", async () => {
    naFila.mockRejectedValue(new RegraDeNegocio("Não deu."));
    await expect(enviar()).rejects.toThrow("Não deu.");
    expect(apagar.mock.calls).toEqual([[guardar.mock.calls[0]?.at(0)]]);
  });

  it("outro erro: o arquivo fica", async () => {
    naFila.mockRejectedValue(new Error("conexão caiu"));
    await expect(enviar()).rejects.toThrow("conexão caiu");
    expect(guardar).toHaveBeenCalledOnce();
    expect(apagar).not.toHaveBeenCalled();
  });
});
