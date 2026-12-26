import { describe, expect, it, vi } from "vitest";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { cadastrarAnunciante, EMAIL_INVALIDO } from "./anunciantes";
import type { Dono } from "./dono";

vi.mock("server-only", () => ({}));

// O banco conta caracteres; o `length` do JavaScript conta unidades, e um
// emoji vale duas. Se o código deixasse passar o que a trava recusa, a linha
// inteira, com o contato, iria para o log do servidor de banco.
describe("e-mail de pedidos curto demais para a trava do banco", () => {
  it.each([
    "a@b.c",
    "\u{1F600}@b.c",
  ])("recusa %s sem escrever", async (email) => {
    const respostas = [
      "11.222.333/0001-81",
      "Loja",
      "Loja Ltda",
      "",
      "1",
      "MG",
      "Contato",
      "",
      email,
    ];
    const ditos: string[] = [];
    const terminal: Terminal = {
      perguntar: async () => respostas.shift() ?? "",
      perguntarEmSegredo: async () => "",
      dizer: (recado) => ditos.push(recado),
    };
    const consultas: string[] = [];
    const dono: Dono = {
      async query<T>(sql: string) {
        consultas.push(sql);
        return { rows: [] as T[], rowCount: 0 };
      },
    };
    expect(await cadastrarAnunciante(terminal, dono)).toBe(false);
    expect(ditos.at(-1)).toBe(EMAIL_INVALIDO);
    // Só a procura do CNPJ.
    expect(consultas).toHaveLength(1);
  });
});

describe("site recusado", () => {
  it("a frase diz o que o site pode ter, inteira", async () => {
    const respostas = [
      "11.222.333/0001-81",
      "Loja",
      "Loja Ltda",
      "https://loja.com.br:8443",
    ];
    const ditos: string[] = [];
    const terminal: Terminal = {
      perguntar: async () => respostas.shift() ?? "",
      perguntarEmSegredo: async () => "",
      dizer: (recado) => ditos.push(recado),
    };
    const dono: Dono = {
      async query<T>() {
        return { rows: [] as T[], rowCount: 0 };
      },
    };
    expect(await cadastrarAnunciante(terminal, dono)).toBe(false);
    expect(ditos.at(-1)).toBe(
      "O site (só https:// com um domínio público, sem porta, usuário nem senha, até 200 letras) não serve. Nada foi gravado.",
    );
  });
});
