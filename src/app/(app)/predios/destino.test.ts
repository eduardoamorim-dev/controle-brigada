import { beforeEach, describe, expect, it, vi } from "vitest";

// Os desvios da Estrutura antiga: a sessão antes de tudo, e só depois o
// endereço novo. A sessão e o `redirect` do Next são trocados por dublês que
// anotam a ordem das chamadas.

const chamadas: string[] = [];
const sessao = vi.hoisted(() => ({ entrou: true }));

vi.mock("@/modulos/identidade/sessao", () => ({
  exigirContexto: async () => {
    chamadas.push("sessao");
    if (!sessao.entrou) throw new Error("para a entrada");
    return { ator: {} };
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (para: string) => {
    chamadas.push(para);
    throw new Error("desvio");
  },
}));

import { irParaPredios } from "./destino";

const ID = "0a075b11-9f82-4a71-a53a-ab4fc6c8cf73";

beforeEach(() => {
  chamadas.length = 0;
  sessao.entrou = true;
});

describe("desvios da Estrutura antiga", () => {
  it("cada endereço antigo vai ao seu lugar, depois da sessão", async () => {
    const casos = [
      [{ de: "estrutura" }, { arquivados: "1" }, "/predios?arquivados=1"],
      [{ de: "nova" }, {}, "/predios?adicionar=edificacao"],
      [
        { de: "nova" },
        { unidade: ID },
        `/predios?adicionar=edificacao&unidade=${ID}`,
      ],
      [{ de: "edificacao", id: ID }, {}, `/predios/${ID}?ver=locais`],
      [{ de: "andares", id: ID }, {}, `/predios/${ID}?ver=locais&andares=1`],
    ] as const;
    for (const [antigo, busca, para] of casos) {
      chamadas.length = 0;
      await irParaPredios(async () => antigo, Promise.resolve(busca)).catch(
        () => {},
      );
      expect(chamadas).toEqual(["sessao", para]);
    }
  });

  it("sem sessão não lê o endereço nem monta nada", async () => {
    sessao.entrou = false;
    const antigo = vi.fn(async () => ({ de: "estrutura" }) as const);
    await irParaPredios(antigo).catch(() => {});
    expect(chamadas).toEqual(["sessao"]);
    expect(antigo).not.toHaveBeenCalled();
  });

  it("id torto cai na lista", async () => {
    await irParaPredios(async () => ({ de: "edificacao", id: "../x" })).catch(
      () => {},
    );
    expect(chamadas[1]).toBe("/predios");
  });
});
