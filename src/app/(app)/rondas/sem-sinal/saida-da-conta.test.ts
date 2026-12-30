import { describe, expect, it } from "vitest";
import { aoSairEmOutraAba, avisarQueAContaSaiu } from "./saida-da-conta";

/** O recado entre abas chega em outra volta do laço: espera um pouco. */
const umInstante = () => new Promise((r) => setTimeout(r, 50));

describe("a saída da conta dita às outras abas", () => {
  it("quem ouve fica sabendo quando a conta sai", async () => {
    let vezes = 0;
    const parar = aoSairEmOutraAba(() => {
      vezes++;
    });
    avisarQueAContaSaiu();
    await umInstante();
    parar();
    expect(vezes).toBe(1);
  });

  it("quem parou de ouvir não é mais chamado", async () => {
    let vezes = 0;
    const parar = aoSairEmOutraAba(() => {
      vezes++;
    });
    parar();
    avisarQueAContaSaiu();
    await umInstante();
    expect(vezes).toBe(0);
  });

  it("sem o canal do navegador, nada quebra e ninguém é chamado", async () => {
    const guardado = globalThis.BroadcastChannel;
    // Navegador antigo: o canal não existe.
    Reflect.deleteProperty(globalThis, "BroadcastChannel");
    try {
      let vezes = 0;
      const parar = aoSairEmOutraAba(() => {
        vezes++;
      });
      expect(() => avisarQueAContaSaiu()).not.toThrow();
      await umInstante();
      parar();
      expect(vezes).toBe(0);
    } finally {
      globalThis.BroadcastChannel = guardado;
    }
  });
});
