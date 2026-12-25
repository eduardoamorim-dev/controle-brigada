import { describe, expect, it, vi } from "vitest";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { type Dono, RecusaDoComando } from "@/modulos/plataforma/dono";
import { rodarComoDono } from "./terminal-do-dono";

vi.mock("server-only", () => ({}));

// O número com que o comando sai: quem o chama por um roteiro decide por
// ele. Recusa nenhuma pode sair com 0.
describe("o código de saída dos comandos do dono", () => {
  const terminal: Terminal = {
    perguntar: async () => "",
    perguntarEmSegredo: async () => "",
    dizer: () => {},
  };
  function dono() {
    const fechado = { vezes: 0 };
    const d = {
      query: async () => ({ rows: [], rowCount: 0 }),
      end: async () => {
        fechado.vezes++;
      },
    } as unknown as Dono & { end(): Promise<void> };
    return { abrir: async () => d, fechado };
  }

  it("0 quando o diálogo fez, e a conexão do dono é fechada", async () => {
    const { abrir, fechado } = dono();
    const avisos: string[] = [];
    expect(
      await rodarComoDono(
        async () => true,
        terminal,
        abrir,
        (f) => avisos.push(f),
      ),
    ).toBe(0);
    expect(fechado.vezes).toBe(1);
    expect(avisos).toEqual([]);
  });

  it("1 quando o diálogo recusou ou não fez nada", async () => {
    const { abrir, fechado } = dono();
    expect(await rodarComoDono(async () => false, terminal, abrir)).toBe(1);
    expect(fechado.vezes).toBe(1);
  });

  it("1 com a frase pronta quando a conexão é recusada, antes do diálogo", async () => {
    const avisos: string[] = [];
    let rodou = false;
    const codigo = await rodarComoDono(
      async () => {
        rodou = true;
        return true;
      },
      terminal,
      async () => {
        throw new RecusaDoComando("Esta conexão não é a do dono do banco.");
      },
      (f) => avisos.push(f),
    );
    expect(codigo).toBe(1);
    expect(rodou).toBe(false);
    expect(avisos).toEqual(["Esta conexão não é a do dono do banco."]);
  });

  it("1 quando o diálogo quebra no meio: só o tipo e o código do banco, nunca a mensagem, e a conexão é fechada", async () => {
    const { abrir, fechado } = dono();
    const avisos: string[] = [];
    const codigo = await rodarComoDono(
      async () => {
        throw Object.assign(
          new Error("postgres://dono:SENHA-DO-DONO@servidor/banco recusou"),
          { code: "28P01" },
        );
      },
      terminal,
      abrir,
      (f) => avisos.push(f),
    );
    expect(codigo).toBe(1);
    expect(avisos).toEqual(["Falhou (Error 28P01)."]);
    expect(fechado.vezes).toBe(1);
  });

  it("código que não tem cara de código do banco não é repetido", async () => {
    const { abrir } = dono();
    const avisos: string[] = [];
    await rodarComoDono(
      async () => {
        throw Object.assign(new Error("x"), { code: "segredo na frase" });
      },
      terminal,
      abrir,
      (f) => avisos.push(f),
    );
    expect(avisos).toEqual(["Falhou (Error)."]);
  });
});
