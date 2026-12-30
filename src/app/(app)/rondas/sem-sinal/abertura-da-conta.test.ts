import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aberturaDaConta } from "./abertura-da-conta";

/** O recado entre abas chega em outra volta do laço: espera um pouco. */
const umInstante = () => new Promise((r) => setTimeout(r, 50));

type Canal = typeof import("./saida-da-conta");

/**
 * Uma aba de verdade: o canal entre abas e a anotação "de quem é o aparelho"
 * (a que o Sair lê) são os do app; só a limpeza e a pergunta ao servidor são
 * de mentira.
 */
async function abrirAba() {
  vi.resetModules();
  const canal: Canal = await import("./saida-da-conta");
  // No navegador a aba começa a ouvir as outras assim que a página carrega;
  // aqui, fora dele, só quando é usada. Ligar e desligar um ouvinte dá o
  // mesmo começo.
  canal.aoSairEmOutraAba(() => {})();
  const guarda = await import("./guarda");
  const limpezas: string[] = [];
  /** O que o servidor responde: a chave da sessão, `false` ou "não sei". */
  const servidor: { sessao: string | false | undefined; perguntas: number } = {
    sessao: false,
    perguntas: 0,
  };
  const abrirAreaLogada = (chaveLocal: string) =>
    aberturaDaConta(chaveLocal, {
      lembraUmaSaida: canal.lembraUmaSaida,
      definirConta: guarda.definirConta,
      limparOAlheio: (chave) => void limpezas.push(chave),
      conferir: (chave, aindaVale) =>
        canal.conferirContaAberta(
          chave,
          async () => {
            servidor.perguntas++;
            return servidor.sessao;
          },
          aindaVale,
        ),
    });
  return {
    canal,
    /** De quem o Sair acha que é o aparelho. */
    contaDoSair: guarda.contaAtual,
    limpezas,
    servidor,
    abrirAreaLogada,
  };
}

const abertos: BroadcastChannel[] = [];
const CanalDoNavegador = globalThis.BroadcastChannel;
beforeEach(() => {
  globalThis.BroadcastChannel = class extends CanalDoNavegador {
    constructor(nome: string) {
      super(nome);
      abertos.push(this);
    }
  };
});
afterEach(() => {
  for (const c of abertos.splice(0)) c.close();
  globalThis.BroadcastChannel = CanalDoNavegador;
});

describe("a área logada abre numa aba", () => {
  it("sem saída lembrada: anota a conta, limpa o alheio uma vez e não pergunta nada", async () => {
    const aba = await abrirAba();
    const pagina = aba.abrirAreaLogada("conta-x");
    expect(aba.contaDoSair()).toBe("conta-x");
    expect(aba.limpezas).toEqual(["conta-x"]);
    expect(await pagina.conferir()).toBe("aberta");
    expect(aba.servidor.perguntas).toBe(0);
  });

  it("a volta da rede, sem saída lembrada, não apaga nada", async () => {
    // A sessão desta página acabou no servidor sem ninguém apertar Sair:
    // nenhuma aba ouviu "saiu". Outra conta pode ter entrado em outra aba.
    const aba = await abrirAba();
    const pagina = aba.abrirAreaLogada("conta-x");
    expect(aba.limpezas).toHaveLength(1);
    // O sinal cai e volta, três vezes: a página confere de novo a cada volta.
    for (let i = 0; i < 3; i++) await pagina.conferir();
    // A limpeza foi só a da abertura.
    expect(aba.limpezas).toHaveLength(1);
  });

  it("depois do 'entrou' da mesma conta em outra aba, o Sair sabe de quem é o aparelho", async () => {
    const [parada, outra] = [await abrirAba(), await abrirAba()];
    // A primeira abertura, com a conta de fato aberta: limpa o alheio.
    parada.abrirAreaLogada("conta-x").fechar();
    expect(parada.limpezas.splice(0)).toEqual(["conta-x"]);
    outra.canal.contaAberta("conta-x");
    await umInstante();
    // A dona sai na outra aba; esta cai na entrada e volta pelo navegador,
    // ainda sem ninguém ter entrado.
    outra.canal.avisarQueAContaSaiu();
    await umInstante();
    parada.servidor.sessao = false;
    const pagina = parada.abrirAreaLogada("conta-x");
    expect(await pagina.conferir()).toBe("nao");
    // A saída continua valendo, nada alheio foi limpo, mas a página já está
    // anotada: é disso que o Sair precisa.
    expect(parada.canal.lembraUmaSaida()).toBe(true);
    expect(parada.limpezas).toEqual([]);
    expect(parada.contaDoSair()).toBe("conta-x");
    // A dona entra de novo na outra aba: o "entrou" faz esta esquecer a
    // saída, sem ninguém aqui chamar nada.
    outra.canal.contaAberta("conta-x");
    await umInstante();
    expect(parada.canal.lembraUmaSaida()).toBe(false);
    // E o Sair desta aba sabe de quem é o que há para apagar.
    expect(parada.contaDoSair()).toBe("conta-x");
  });

  it("lembra uma saída e a sessão é desta conta: limpa só depois de o servidor dizer, e uma vez", async () => {
    const [parada, outra] = [await abrirAba(), await abrirAba()];
    outra.canal.avisarQueAContaSaiu();
    await umInstante();
    const pagina = parada.abrirAreaLogada("conta-x");
    expect(parada.limpezas).toEqual([]);
    // Sem rede não dá para saber: nada é limpo.
    parada.servidor.sessao = undefined;
    expect(await pagina.conferir()).toBe("nao");
    expect(parada.limpezas).toEqual([]);
    // O sinal volta e o servidor confirma: agora sim.
    parada.servidor.sessao = "conta-x";
    expect(await pagina.conferir()).toBe("aberta");
    expect(parada.limpezas).toEqual(["conta-x"]);
    await pagina.conferir();
    expect(parada.limpezas).toHaveLength(1);
  });

  it("lembra uma saída e a sessão é de OUTRA conta: anota a página, mas não limpa nada dela", async () => {
    const [parada, outra] = [await abrirAba(), await abrirAba()];
    outra.canal.avisarQueAContaSaiu();
    await umInstante();
    parada.servidor.sessao = "conta-y";
    const pagina = parada.abrirAreaLogada("conta-x");
    expect(await pagina.conferir()).toBe("outra");
    expect(await pagina.conferir()).toBe("outra");
    expect(parada.limpezas).toEqual([]);
    expect(parada.contaDoSair()).toBe("conta-x");
  });

  it("a página sai da tela: a anotação some e a resposta atrasada não limpa nada", async () => {
    const [parada, outra] = [await abrirAba(), await abrirAba()];
    outra.canal.avisarQueAContaSaiu();
    await umInstante();
    parada.servidor.sessao = "conta-x";
    const pagina = parada.abrirAreaLogada("conta-x");
    const resposta = pagina.conferir();
    pagina.fechar();
    expect(await resposta).toBe("nao");
    expect(parada.limpezas).toEqual([]);
    expect(parada.contaDoSair()).toBeUndefined();
  });
});
