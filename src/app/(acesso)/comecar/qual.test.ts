import { describe, expect, it } from "vitest";
import { oQueMostrar } from "./qual";

describe("o que a página de quem está sem empresa mostra", () => {
  it("conta da plataforma vê só o recado, mesmo tendo e-mail", () => {
    expect(oQueMostrar({ daPlataforma: true, temEmail: true })).toBe(
      "nao_usa_por_aqui",
    );
  });

  it("conta da plataforma sem e-mail também vê só o recado", () => {
    expect(oQueMostrar({ daPlataforma: true, temEmail: false })).toBe(
      "nao_usa_por_aqui",
    );
  });

  it("conta de CPF, sem a marca, continua com o recado de CPF", () => {
    expect(oQueMostrar({ daPlataforma: false, temEmail: false })).toBe(
      "so_cpf",
    );
  });

  it("conta comum com e-mail continua vendo o formulário", () => {
    expect(oQueMostrar({ daPlataforma: false, temEmail: true })).toBe(
      "criar_empresa",
    );
  });
});
