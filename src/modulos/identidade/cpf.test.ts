import { describe, expect, it } from "vitest";
import { cpfValido, formatarCpf, limparCpf, mascararCpf } from "./cpf";

describe("cpf", () => {
  it("aceita CPF válido com e sem pontuação", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("52998224725")).toBe(true);
  });

  it("recusa dígito verificador errado", () => {
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("529.982.247-35")).toBe(false);
  });

  it("recusa sequências repetidas e tamanhos errados", () => {
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("00000000000")).toBe(false);
    expect(cpfValido("5299822472")).toBe(false);
    expect(cpfValido("")).toBe(false);
  });

  it("limpa, formata e mascara", () => {
    expect(limparCpf("529.982.247-25")).toBe("52998224725");
    expect(formatarCpf("52998224725")).toBe("529.982.247-25");
    expect(mascararCpf("52998224725")).toBe("***.982.247-**");
  });
});
