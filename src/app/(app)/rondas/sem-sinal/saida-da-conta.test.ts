import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** O recado entre abas chega em outra volta do laço: espera um pouco. */
const umInstante = () => new Promise((r) => setTimeout(r, 50));

type Aba = typeof import("./saida-da-conta");

/** Cada carga do módulo é uma aba: tem o seu número e a sua lembrança. */
async function abrirAba(): Promise<Aba> {
  vi.resetModules();
  return import("./saida-da-conta");
}

/** Liga um ouvinte e anota como ele foi chamado (ao vivo ou não). */
function ouvir(aba: Aba) {
  const chamadas: boolean[] = [];
  const parar = aba.aoSairEmOutraAba((aoVivo) => chamadas.push(aoVivo));
  return { chamadas, parar };
}

/** Os canais abertos no teste, para fechar no fim. */
const abertos: BroadcastChannel[] = [];
const Canal = globalThis.BroadcastChannel;

beforeEach(() => {
  globalThis.BroadcastChannel = class extends Canal {
    constructor(nome: string) {
      super(nome);
      abertos.push(this);
    }
  };
});
afterEach(() => {
  for (const c of abertos.splice(0)) c.close();
  globalThis.BroadcastChannel = Canal;
});

describe("a saída da conta dita às outras abas", () => {
  it("a outra aba fica sabendo, ao vivo, quando a conta sai", async () => {
    const [a, b] = [await abrirAba(), await abrirAba()];
    const { chamadas } = ouvir(a);
    b.avisarQueAContaSaiu();
    await umInstante();
    expect(chamadas).toEqual([true]);
  });

  it("a aba que saiu não se dá por saída", async () => {
    const a = await abrirAba();
    const { chamadas } = ouvir(a);
    a.avisarQueAContaSaiu();
    await umInstante();
    expect(chamadas).toEqual([]);
  });

  it("quem começa a ouvir depois da saída é posto a par, e não ao vivo", async () => {
    const [a, b] = [await abrirAba(), await abrirAba()];
    a.contaAberta("conta-x");
    b.contaAberta("conta-x");
    await umInstante();
    b.avisarQueAContaSaiu();
    await umInstante();
    const { chamadas } = ouvir(a);
    await umInstante();
    expect(chamadas).toEqual([false]);
  });

  it("aba parada: a mesma conta saiu e entrou de novo em outra aba, e a saída é esquecida", async () => {
    const [parada, outra] = [await abrirAba(), await abrirAba()];
    parada.contaAberta("conta-x");
    outra.contaAberta("conta-x");
    await umInstante();
    outra.avisarQueAContaSaiu();
    await umInstante();
    // A pessoa entra de novo na outra aba: a área logada abre lá.
    outra.contaAberta("conta-x");
    await umInstante();
    // Na aba parada, a janela sem sinal abre só agora: ninguém a manda embora.
    const { chamadas } = ouvir(parada);
    await umInstante();
    expect(chamadas).toEqual([]);
    // E uma saída nova volta a valer, ao vivo.
    outra.avisarQueAContaSaiu();
    await umInstante();
    expect(chamadas).toEqual([true]);
  });

  it("aba parada: quem entrou na outra aba foi OUTRA conta, e a saída continua valendo", async () => {
    const [parada, outra] = [await abrirAba(), await abrirAba()];
    parada.contaAberta("conta-x");
    outra.contaAberta("conta-x");
    await umInstante();
    outra.avisarQueAContaSaiu();
    await umInstante();
    outra.contaAberta("conta-y");
    await umInstante();
    const { chamadas } = ouvir(parada);
    await umInstante();
    // Posta a par, sem ser ao vivo: quem ouve não apaga nada da conta nova.
    expect(chamadas).toEqual([false]);
  });

  it("entrou de novo na mesma aba: a saída de antes é esquecida", async () => {
    const [a, b] = [await abrirAba(), await abrirAba()];
    a.contaAberta("conta-x");
    b.avisarQueAContaSaiu();
    await umInstante();
    a.contaAberta("conta-x");
    const { chamadas } = ouvir(a);
    await umInstante();
    expect(chamadas).toEqual([]);
  });

  it("quem parou de ouvir não é mais chamado", async () => {
    const [a, b] = [await abrirAba(), await abrirAba()];
    const { chamadas, parar } = ouvir(a);
    parar();
    b.avisarQueAContaSaiu();
    await umInstante();
    expect(chamadas).toEqual([]);
  });

  it("sem o canal do navegador, nada quebra e ninguém é chamado", async () => {
    // Navegador antigo: o canal não existe.
    Reflect.deleteProperty(globalThis, "BroadcastChannel");
    const a = await abrirAba();
    const { chamadas, parar } = ouvir(a);
    expect(() => {
      a.contaAberta("conta-x");
      a.avisarQueAContaSaiu();
    }).not.toThrow();
    await umInstante();
    parar();
    expect(chamadas).toEqual([]);
  });
});
