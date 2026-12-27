import { beforeEach, describe, expect, it, vi } from "vitest";

// O desvio do endereço antigo da ficha: a sessão antes de tudo, e só depois o
// endereço novo. A sessão e o `redirect` do Next são trocados por dublês que
// anotam a ordem das chamadas.

const chamadas: string[] = [];
const sessao = vi.hoisted(() => ({ entrou: true }));

vi.mock("@/modulos/identidade/sessao", () => ({
  exigirContexto: async () => {
    chamadas.push("sessao");
    // Sem sessão, o de verdade desvia para a entrada: nada depois dele roda.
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

import { irParaAJanela } from "./desvio";

const ID = "0a075b11-9f82-4a71-a53a-ab4fc6c8cf73";
const ir = (id: string, busca: Record<string, string> = {}) =>
  irParaAJanela(Promise.resolve({ id }), Promise.resolve(busca)).catch(
    () => {},
  );

beforeEach(() => {
  chamadas.length = 0;
  sessao.entrou = true;
});

describe("desvio do endereço antigo da ficha", () => {
  it("obtém a sessão antes de desviar para a lista com a janela", async () => {
    await ir(ID);
    expect(chamadas).toEqual(["sessao", `/equipamentos?item=${ID}`]);
  });

  it("sem sessão não monta endereço nenhum, nem lê o que veio", async () => {
    sessao.entrou = false;
    const parametros = Promise.resolve({ id: ID });
    const busca = Promise.resolve({});
    // Esperar uma promessa é chamar o `then` dela.
    const lidos = [vi.spyOn(parametros, "then"), vi.spyOn(busca, "then")];
    await irParaAJanela(parametros, busca).catch(() => {});
    expect(chamadas).toEqual(["sessao"]);
    for (const lido of lidos) expect(lido).not.toHaveBeenCalled();
  });

  it("leva junto o código da etiqueta, e só se for um código de QR", async () => {
    await ir(ID, { etiqueta: "não é código <script>" });
    expect(chamadas[1]).toBe(`/equipamentos?item=${ID}`);
  });
});
