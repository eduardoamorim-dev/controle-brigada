import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AcessoNegado } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { type Armazenamento, comArquivo, emDisco } from "./armazenamento";

vi.mock("server-only", () => ({}));

let pasta: string;
let disco: Armazenamento;
beforeAll(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), "arquivos-"));
  disco = emDisco(pasta);
});
afterAll(async () => {
  await rm(pasta, { recursive: true, force: true });
});

const nova = () => `${randomUUID()}/${randomUUID()}`;
const x = Buffer.from("x");

describe("disco", () => {
  it("guarda, lê, apaga e não dá endereço", async () => {
    const chave = nova();
    await disco.guardar(chave, x);
    expect(await disco.ler(chave)).toEqual(x);
    expect(await readFile(path.join(pasta, ".gitignore"), "utf8")).toBe("*\n");
    expect(await disco.enderecoDeLeitura(chave, 60)).toBeNull();
    await disco.apagar(chave);
    expect(await disco.ler(chave)).toBeNull();
  });

  it("nunca grava por cima", async () => {
    const chave = nova();
    await disco.guardar(chave, x);
    await expect(disco.guardar(chave, Buffer.from("y"))).rejects.toMatchObject({
      code: "EEXIST",
    });
    expect(await disco.ler(chave)).toEqual(x);
  });

  const id = randomUUID();
  it.each([
    "../../.env.local",
    `${id}/${"-".repeat(36)}`,
    `${id}/${"a".repeat(36)}`,
    `${id.toUpperCase()}/${id}`,
    `${id}/${id}/${id}`,
    `${id}/${id}.jpg`,
    `x${id}/${id}`,
    id,
  ])("recusa a chave %s nas quatro funções", async (chave) => {
    for (const pedido of [
      () => disco.guardar(chave, x),
      () => disco.ler(chave),
      () => disco.apagar(chave),
      () => disco.enderecoDeLeitura(chave, 60),
    ]) {
      await expect(pedido()).rejects.toThrow("inválida");
    }
  });
});

describe("arquivo e linha", () => {
  const falha = (erro: unknown) => () => Promise.reject(erro);

  it("linha gravada: o arquivo fica e volta o resultado", async () => {
    const chave = nova();
    expect(await comArquivo(disco, chave, x, async () => 7)).toBe(7);
    expect(await disco.ler(chave)).toEqual(x);
  });

  it.each([
    new RegraDeNegocio("Não deu."),
    new AcessoNegado("rondas.inspecionar"),
  ])("recusa certa (%s): o arquivo sai", async (erro) => {
    const chave = nova();
    await expect(comArquivo(disco, chave, x, falha(erro))).rejects.toBe(erro);
    expect(await disco.ler(chave)).toBeNull();
  });

  // A conexão pode ter caído depois do commit: a linha existiria.
  it("outro erro: o arquivo fica", async () => {
    const chave = nova();
    const erro = new Error("Connection terminated unexpectedly");
    await expect(comArquivo(disco, chave, x, falha(erro))).rejects.toBe(erro);
    expect(await disco.ler(chave)).toEqual(x);
  });

  it("falha ao apagar não esconde a recusa", async () => {
    const recado = vi.spyOn(console, "error").mockImplementation(() => {});
    const erro = new RegraDeNegocio("Não deu.");
    const teimoso = {
      ...disco,
      apagar: () => Promise.reject(new Error("disco cheio")),
    };
    await expect(comArquivo(teimoso, nova(), x, falha(erro))).rejects.toBe(
      erro,
    );
    expect(recado).toHaveBeenCalledOnce();
    recado.mockRestore();
  });

  // O arquivo que já estava lá é de outra linha: não se toca.
  it("se não grava o arquivo, não grava linha nem apaga", async () => {
    const chave = nova();
    await disco.guardar(chave, x);
    const linha = vi.fn();
    await expect(
      comArquivo(disco, chave, Buffer.from("y"), linha),
    ).rejects.toMatchObject({ code: "EEXIST" });
    expect(linha).not.toHaveBeenCalled();
    expect(await disco.ler(chave)).toEqual(x);
  });
});
