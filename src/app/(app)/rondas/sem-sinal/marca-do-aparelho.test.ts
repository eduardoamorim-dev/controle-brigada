import { describe, expect, it } from "vitest";
import {
  abertaHaTempoDemais,
  apagarMarca,
  apagarMarcaDeOutraConta,
  apagarMarcaDestaConta,
  DIAS_COM_A_PAGINA_ABERTA,
  lerMarca,
  marcaNoSair,
  porMarca,
  reporMarca,
  reporMarcaNaAbertura,
} from "./marca-do-aparelho";

const CHAVE = "brigada:sem-sinal:marca";
const AGORA = Date.parse("2026-12-27T12:00:00Z");
const amanha = "2026-12-28T23:59:59Z";
const depois = "2026-12-29T23:59:59Z";

function gaveta(inicio: Record<string, string> = {}) {
  const dados = new Map(Object.entries(inicio));
  return {
    dados,
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => void dados.set(k, v),
    removeItem: (k: string) => void dados.delete(k),
  };
}

describe("a marca do aparelho", () => {
  it("guarda só a chave, o usuário e a validade", () => {
    const g = gaveta();
    const nova = { chaveLocal: "a", usuarioId: "u1", ate: amanha };
    expect(porMarca({ ...nova, nome: "Fulana" } as typeof nova, AGORA, g)).toBe(
      true,
    );
    expect(JSON.parse(g.dados.get(CHAVE) ?? "")).toEqual(nova);
    expect(lerMarca(AGORA, g)).toEqual(nova);
  });

  it("vencida some e não vale", () => {
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: amanha }, AGORA, g);
    expect(lerMarca(Date.parse(depois), g)).toBeNull();
    expect(g.dados.has(CHAVE)).toBe(false);
  });

  it("estragada some e não vale", () => {
    for (const cru of [
      '{"chaveLocal":"a"}',
      "[]",
      "null",
      '{"chaveLocal":1,"usuarioId":"u","ate":"x"}',
    ]) {
      const g = gaveta({ [CHAVE]: cru });
      expect(lerMarca(AGORA, g)).toBeNull();
    }
    expect(lerMarca(AGORA, gaveta({ [CHAVE]: "{não é json" }))).toBeNull();
  });

  it("da mesma conta fica a validade mais longa", () => {
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: depois }, AGORA, g);
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: amanha }, AGORA, g);
    expect(lerMarca(AGORA, g)?.ate).toBe(depois);
  });

  it("de outra conta a antiga é substituída, sem herdar a validade", () => {
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: depois }, AGORA, g);
    porMarca({ chaveLocal: "b", usuarioId: "u2", ate: amanha }, AGORA, g);
    expect(lerMarca(AGORA, g)).toEqual({
      chaveLocal: "b",
      usuarioId: "u2",
      ate: amanha,
    });
  });

  it("outra conta entrando apaga a marca; a mesma conta não", () => {
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: amanha }, AGORA, g);
    apagarMarcaDeOutraConta("a", AGORA, g);
    expect(lerMarca(AGORA, g)).not.toBeNull();
    apagarMarcaDeOutraConta("b", AGORA, g);
    expect(lerMarca(AGORA, g)).toBeNull();
  });

  it("a página de conta anterior apaga a marca dela, nunca a de quem entrou depois", () => {
    // A marca ainda é desta página: some.
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: amanha }, AGORA, g);
    apagarMarcaDestaConta("a", AGORA, g);
    expect(lerMarca(AGORA, g)).toBeNull();
    // A outra conta entrou e guardou um pavimento: a marca é dela, e fica.
    porMarca({ chaveLocal: "b", usuarioId: "u2", ate: amanha }, AGORA, g);
    apagarMarcaDestaConta("a", AGORA, g);
    expect(lerMarca(AGORA, g)).toEqual({
      chaveLocal: "b",
      usuarioId: "u2",
      ate: amanha,
    });
    // Sem marca e sem gaveta, nada quebra.
    apagarMarcaDestaConta("a", AGORA, gaveta());
    apagarMarcaDestaConta("a", AGORA, undefined);
  });

  it("Sair numa página de conta anterior não tira a marca de quem está com a conta aberta", () => {
    const daOutra = { chaveLocal: "b", usuarioId: "u2", ate: amanha };
    // Pediu para sair (sem conexão a sessão nem encerra): a marca da outra
    // conta fica, inteira.
    const g = gaveta();
    porMarca(daOutra, AGORA, g);
    marcaNoSair("pediu", "a", AGORA, g);
    expect(lerMarca(AGORA, g)).toEqual(daOutra);
    // Só quando o servidor encerra a sessão aberta é que ela sai.
    marcaNoSair("encerrou", "a", AGORA, g);
    expect(lerMarca(AGORA, g)).toBeNull();
  });

  it("Sair na página da própria conta tira a marca já ao pedir", () => {
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: amanha }, AGORA, g);
    marcaNoSair("pediu", "a", AGORA, g);
    expect(lerMarca(AGORA, g)).toBeNull();
    // Sem saber de que conta a página é, sai a marca que houver.
    porMarca({ chaveLocal: "b", usuarioId: "u2", ate: amanha }, AGORA, g);
    marcaNoSair("pediu", undefined, AGORA, g);
    expect(lerMarca(AGORA, g)).toBeNull();
  });

  describe("a marca volta ao abrir a ronda", () => {
    const conta = { chaveLocal: "a", usuarioId: "u1" };
    const vencido = "2026-12-26T23:59:59Z";

    it("com pacote válido desta conta e sem marca, repõe com a validade mais longa", () => {
      const g = gaveta();
      const pacotes = [
        { chaveLocal: "a", valeAte: amanha },
        { chaveLocal: "a", valeAte: depois },
      ];
      expect(reporMarca(conta, pacotes, AGORA, g)).toBe(true);
      expect(lerMarca(AGORA, g)).toEqual({ ...conta, ate: depois });
    });

    it("pacote de outra conta não marca", () => {
      const g = gaveta();
      const pacotes = [{ chaveLocal: "b", valeAte: depois }];
      expect(reporMarca(conta, pacotes, AGORA, g)).toBe(false);
      expect(lerMarca(AGORA, g)).toBeNull();
    });

    it("pacote vencido não marca", () => {
      const g = gaveta();
      const pacotes = [{ chaveLocal: "a", valeAte: vencido }];
      expect(reporMarca(conta, pacotes, AGORA, g)).toBe(false);
      expect(lerMarca(AGORA, g)).toBeNull();
    });

    it("sem pacote nenhum não marca", () => {
      const g = gaveta();
      expect(reporMarca(conta, [], AGORA, g)).toBe(false);
      expect(lerMarca(AGORA, g)).toBeNull();
    });

    it("não passa por cima da marca de outra conta", () => {
      const g = gaveta();
      const daOutra = { chaveLocal: "b", usuarioId: "u2", ate: amanha };
      porMarca(daOutra, AGORA, g);
      const pacotes = [{ chaveLocal: "a", valeAte: depois }];
      expect(reporMarca(conta, pacotes, AGORA, g)).toBe(false);
      expect(lerMarca(AGORA, g)).toEqual(daOutra);
    });

    it("com a marca desta conta já posta, só estica a validade", () => {
      const g = gaveta();
      porMarca({ ...conta, ate: amanha }, AGORA, g);
      const pacotes = [{ chaveLocal: "a", valeAte: depois }];
      expect(reporMarca(conta, pacotes, AGORA, g)).toBe(true);
      expect(lerMarca(AGORA, g)).toEqual({ ...conta, ate: depois });
    });
  });

  it("apagar tira a marca, e sem gaveta nada quebra", () => {
    const g = gaveta();
    porMarca({ chaveLocal: "a", usuarioId: "u1", ate: amanha }, AGORA, g);
    apagarMarca(g);
    expect(g.dados.has(CHAVE)).toBe(false);
    expect(lerMarca(AGORA, undefined)).toBeNull();
    expect(
      porMarca(
        { chaveLocal: "a", usuarioId: "u1", ate: amanha },
        AGORA,
        undefined,
      ),
    ).toBe(false);
  });
});

describe("página aberta há tempo demais", () => {
  const DIA = 24 * 60 * 60 * 1000;
  const T0 = 1_800_000_000_000;

  it("dentro do prazo continua trabalhando", () => {
    expect(abertaHaTempoDemais(T0, T0)).toBe(false);
    expect(
      abertaHaTempoDemais(T0, T0 + DIAS_COM_A_PAGINA_ABERTA * DIA - 1),
    ).toBe(false);
  });

  it("no prazo e depois dele, para", () => {
    expect(abertaHaTempoDemais(T0, T0 + DIAS_COM_A_PAGINA_ABERTA * DIA)).toBe(
      true,
    );
    expect(abertaHaTempoDemais(T0, T0 + 30 * DIA)).toBe(true);
  });

  it("relógio que andou para trás, ou hora ilegível, também para", () => {
    expect(abertaHaTempoDemais(T0, T0 - 1)).toBe(true);
    expect(abertaHaTempoDemais(Number.NaN, T0)).toBe(true);
  });
});

describe("a marca só volta na primeira leitura depois do servidor", () => {
  const conta = { chaveLocal: "a", usuarioId: "u1" };
  const pacote = {
    chaveLocal: "a",
    valeAte: new Date(AGORA + 3_600_000).toISOString(),
  };
  // O que o servidor mandou para a página: um objeto por resposta.
  const carga = { id: "ronda" };

  it("a página abre com pacote válido desta conta: a marca volta", () => {
    const g = gaveta();
    expect(
      reporMarcaNaAbertura(
        new WeakSet(),
        carga,
        conta,
        [pacote],
        false,
        AGORA,
        g,
      ),
    ).toBe(true);
    expect(lerMarca(AGORA, g)?.chaveLocal).toBe("a");
  });

  it("a releitura de uma aba parada não repõe a marca", () => {
    const g = gaveta();
    const vez = new WeakSet<object>();
    reporMarcaNaAbertura(vez, carga, conta, [pacote], false, AGORA, g);
    // A sessão acabou sem Sair e outra conta entrou sem guardar nada: a
    // marca da conta antiga saiu. A aba parada relê os pacotes.
    apagarMarca(g);
    expect(
      reporMarcaNaAbertura(vez, carga, conta, [pacote], false, AGORA, g),
    ).toBe(false);
    expect(lerMarca(AGORA, g)).toBeNull();
  });

  it("voltar pelo histórico (a mesma página, os mesmos dados) não repõe", () => {
    const g = gaveta();
    // A lembrança mora fora da página: montada de novo com os mesmos dados,
    // ela acha a vez já gasta.
    const vez = new WeakSet<object>();
    reporMarcaNaAbertura(vez, carga, conta, [pacote], false, AGORA, g);
    apagarMarca(g);
    const paginaMontadaDeNovo = () =>
      reporMarcaNaAbertura(vez, carga, conta, [pacote], false, AGORA, g);
    expect(paginaMontadaDeNovo()).toBe(false);
    expect(paginaMontadaDeNovo()).toBe(false);
    expect(lerMarca(AGORA, g)).toBeNull();
  });

  it("o servidor respondeu de novo (abriu a ronda outra vez): a vez recomeça", () => {
    const g = gaveta();
    const vez = new WeakSet<object>();
    reporMarcaNaAbertura(vez, carga, conta, [], false, AGORA, g);
    // Mesmo conteúdo, outro objeto: é outra resposta do servidor.
    const outraCarga = { id: "ronda" };
    expect(
      reporMarcaNaAbertura(vez, outraCarga, conta, [pacote], false, AGORA, g),
    ).toBe(true);
    expect(lerMarca(AGORA, g)?.chaveLocal).toBe("a");
  });

  it("o pacote que chega depois da primeira leitura não marca por aqui", () => {
    const g = gaveta();
    const vez = new WeakSet<object>();
    expect(reporMarcaNaAbertura(vez, carga, conta, [], false, AGORA, g)).toBe(
      false,
    );
    // Quem marca é o guardar; a releitura que vem em seguida não.
    expect(
      reporMarcaNaAbertura(vez, carga, conta, [pacote], false, AGORA, g),
    ).toBe(false);
    expect(lerMarca(AGORA, g)).toBeNull();
  });

  it("a aba que lembra uma saída não marca, nem na releitura seguinte", () => {
    const g = gaveta();
    const vez = new WeakSet<object>();
    expect(
      reporMarcaNaAbertura(vez, carga, conta, [pacote], true, AGORA, g),
    ).toBe(false);
    expect(
      reporMarcaNaAbertura(vez, carga, conta, [pacote], false, AGORA, g),
    ).toBe(false);
    expect(lerMarca(AGORA, g)).toBeNull();
  });
});
