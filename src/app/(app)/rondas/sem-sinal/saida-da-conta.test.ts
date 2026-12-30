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

// "A área logada abriu" não quer dizer "há sessão": o voltar do navegador
// redesenha a página antiga depois da saída, sem ninguém ter entrado.
describe("a área logada abre numa aba que lembra uma saída", () => {
  /** Duas abas da conta x; a `outra` sai, e a `parada` fica lembrando. */
  async function depoisDaSaida() {
    const [parada, outra, terceira] = [
      await abrirAba(),
      await abrirAba(),
      await abrirAba(),
    ];
    for (const aba of [parada, outra, terceira]) aba.contaAberta("conta-x");
    await umInstante();
    outra.avisarQueAContaSaiu();
    await umInstante();
    return { parada, terceira };
  }

  it("sem sessão: a saída continua valendo e nenhum 'entrou' sai para as outras abas", async () => {
    const { parada, terceira } = await depoisDaSaida();
    const perguntas: number[] = [];
    const abriu = await parada.conferirContaAberta("conta-x", async () => {
      perguntas.push(1);
      return false;
    });
    await umInstante();
    expect(abriu).toBe("nao");
    expect(perguntas).toHaveLength(1);
    // A janela sem sinal aberta nesta aba é posta a par da saída.
    const aqui = ouvir(parada);
    // E a outra aba da mesma conta também segue lembrando.
    const la = ouvir(terceira);
    await umInstante();
    expect(aqui.chamadas).toEqual([false]);
    expect(la.chamadas).toEqual([false]);
  });

  it("sem rede (não dá para saber): fica do lado seguro, a saída continua valendo", async () => {
    const { parada, terceira } = await depoisDaSaida();
    expect(
      await parada.conferirContaAberta("conta-x", async () => undefined),
    ).toBe("nao");
    // A pergunta que quebra também é "não sei".
    expect(
      await parada.conferirContaAberta("conta-x", () =>
        Promise.reject(new Error("sem rede")),
      ),
    ).toBe("nao");
    await umInstante();
    const [aqui, la] = [ouvir(parada), ouvir(terceira)];
    await umInstante();
    expect(aqui.chamadas).toEqual([false]);
    expect(la.chamadas).toEqual([false]);
  });

  it("com sessão: a saída é esquecida aqui e nas outras abas da mesma conta", async () => {
    const { parada, terceira } = await depoisDaSaida();
    expect(
      await parada.conferirContaAberta("conta-x", async () => "conta-x"),
    ).toBe("aberta");
    await umInstante();
    const [aqui, la] = [ouvir(parada), ouvir(terceira)];
    await umInstante();
    expect(aqui.chamadas).toEqual([]);
    expect(la.chamadas).toEqual([]);
  });

  it("a sessão é de OUTRA conta: a saída continua valendo, nenhum 'entrou' sai, e quem chamou fica sabendo", async () => {
    const { parada, terceira } = await depoisDaSaida();
    // Outra conta entrou em outra aba: o servidor responde pela chave dela.
    expect(
      await parada.conferirContaAberta("conta-x", async () => "conta-y"),
    ).toBe("outra");
    await umInstante();
    expect(parada.lembraUmaSaida()).toBe(true);
    // A janela sem sinal desta aba segue posta a par da saída (não grava).
    const [aqui, la] = [ouvir(parada), ouvir(terceira)];
    await umInstante();
    expect(aqui.chamadas).toEqual([false]);
    // E a outra aba da dona não recebeu "entrou": também segue lembrando.
    expect(la.chamadas).toEqual([false]);
  });

  it("a sessão é de outra conta e depois a dona entra de novo: aí sim esquece", async () => {
    const { parada } = await depoisDaSaida();
    expect(
      await parada.conferirContaAberta("conta-x", async () => "conta-y"),
    ).toBe("outra");
    expect(
      await parada.conferirContaAberta("conta-x", async () => "conta-x"),
    ).toBe("aberta");
    expect(parada.lembraUmaSaida()).toBe(false);
  });

  it("sem saída lembrada não pergunta nada ao servidor", async () => {
    const a = await abrirAba();
    let perguntou = false;
    const abriu = await a.conferirContaAberta("conta-x", async () => {
      perguntou = true;
      return false;
    });
    expect(abriu).toBe("aberta");
    expect(perguntou).toBe(false);
  });

  it("outra saída chega durante a pergunta: a resposta velha não esquece nada", async () => {
    const { parada, terceira } = await depoisDaSaida();
    const abriu = await parada.conferirContaAberta("conta-x", async () => {
      terceira.avisarQueAContaSaiu();
      await umInstante();
      return "conta-x";
    });
    expect(abriu).toBe("nao");
    const aqui = ouvir(parada);
    await umInstante();
    expect(aqui.chamadas).toEqual([false]);
  });

  it("a página que pediu já não está na tela: não esquece", async () => {
    const { parada } = await depoisDaSaida();
    expect(
      await parada.conferirContaAberta(
        "conta-x",
        async () => "conta-x",
        () => false,
      ),
    ).toBe("nao");
  });
});

describe("a saída diz de quem eram os rascunhos que apagou", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a outra aba sabe que os desta pessoa foram apagados, e esquece junto com a saída", async () => {
    const [a, b] = [await abrirAba(), await abrirAba()];
    a.contaAberta("conta-x");
    await umInstante();
    // No aparelho, na hora da saída: dois rascunhos da ana.
    const chaves = [
      "brigada:rascunho:ana:r1:e1",
      "brigada:rascunho:ana:r1:e2",
      "outra-coisa",
    ];
    vi.stubGlobal("localStorage", {
      length: chaves.length,
      key: (i: number) => chaves[i] ?? null,
    });
    expect(a.saidaApagouRascunhosDe("ana")).toBe(false);
    b.avisarQueAContaSaiu();
    await umInstante();
    expect(a.saidaApagouRascunhosDe("ana")).toBe(true);
    expect(a.saidaApagouRascunhosDe("bia")).toBe(false);
    a.contaAberta("conta-x");
    expect(a.saidaApagouRascunhosDe("ana")).toBe(false);
  });
});
