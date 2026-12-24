import { describe, expect, it, vi } from "vitest";
import { esquecerLeituras, leituraDividida, vez } from "./leitura-dividida";

describe("vez", () => {
  it("dá uma volta do Node a cada um, mesmo pedida no mesmo instante", async () => {
    let volta = 0;
    let parar = false;
    const contar = () => {
      volta++;
      if (!parar) setImmediate(contar);
    };
    setImmediate(contar);
    const voltas = await Promise.all(
      [1, 2, 3, 4].map(() => vez().then(() => volta)),
    );
    parar = true;
    expect(new Set(voltas).size).toBe(4);
  });
});

describe("leitura dividida", () => {
  const presa = () => new Promise<number>(() => {});

  it("junta quem pede a mesma chave, e não guarda o resultado", async () => {
    const dividir = leituraDividida<number>();
    let leituras = 0;
    const ler = async () => ++leituras;
    const juntos = await Promise.all([
      dividir("x", "a", ler),
      dividir("x", "a", ler),
      dividir("x", "b", ler),
      dividir("y", "a", ler),
    ]);
    expect(juntos).toEqual([1, 1, 2, 3]);
    expect(await dividir("x", "a", ler)).toBe(4);
  });

  it("um erro não fica para o pedido seguinte", async () => {
    const dividir = leituraDividida<number>();
    const falha = () => Promise.reject(new Error("caiu"));
    const dois = [dividir("x", "a", falha), dividir("x", "a", falha)];
    for (const um of dois) await expect(um).rejects.toThrow("caiu");
    expect(await dividir("x", "a", async () => 1)).toBe(1);
  });

  it("retirada a empresa, o pedido seguinte lê de novo", async () => {
    const dividir = leituraDividida<number>();
    let soltar = (_: number) => {};
    const velha = dividir("x", "a", () => new Promise((r) => (soltar = r)));
    const daOutra = dividir("y", "a", presa);
    esquecerLeituras("x");
    const nova = dividir("x", "a", async () => 2);
    soltar(1);
    // Quem já esperava a antiga continua com ela, e a de outra empresa fica.
    expect(await Promise.all([velha, nova])).toEqual([1, 2]);
    expect(dividir("y", "a", presa)).toBe(daOutra);
  });

  it("presa, deixa de receber gente em 5 s, e não leva a nova junto", () => {
    vi.useFakeTimers();
    const dividir = leituraDividida<number>();
    const primeira = dividir("x", "a", presa);
    vi.advanceTimersByTime(3_000);
    esquecerLeituras("x");
    const segunda = dividir("x", "a", presa);
    expect(segunda).not.toBe(primeira);
    // O prazo da primeira vence aqui, e a segunda continua.
    vi.advanceTimersByTime(2_000);
    expect(dividir("x", "a", presa)).toBe(segunda);
    vi.advanceTimersByTime(3_000);
    expect(dividir("x", "a", presa)).not.toBe(segunda);
    vi.useRealTimers();
  });
});
