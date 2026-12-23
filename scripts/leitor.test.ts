import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { criarLeitor } from "./leitor";

describe("leitor do terminal", () => {
  it("devolve a resposta digitada", async () => {
    const entrada = new PassThrough();
    const leitor = criarLeitor(entrada, new PassThrough());
    const resposta = leitor.perguntar("? ");
    entrada.write("sim\n");
    expect(await resposta).toBe("sim");
    leitor.fechar();
  });

  it("falha se a entrada acaba no meio, ou já tinha acabado", async () => {
    const entrada = new PassThrough();
    const leitor = criarLeitor(entrada, new PassThrough());
    const resposta = leitor.perguntar("? ");
    entrada.end();
    await expect(resposta).rejects.toThrow("entrada encerrada");
    await expect(leitor.perguntar("? ")).rejects.toThrow();
  });
});
