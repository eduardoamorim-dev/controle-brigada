import { beforeEach, describe, expect, it, vi } from "vitest";

// A sessão e os desvios do Next são trocados por dublês que anotam a ordem
// das chamadas; a conta do endereço (`enderecoNovoDaLista`) é a de verdade.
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
  notFound: () => {
    chamadas.push("404");
    throw new Error("não encontrada");
  },
}));

import { enderecoNovoDaLista, irParaALista } from "./desvio";

const UNIDADE = "11111111-1111-4111-8111-111111111111";
const PREDIO = "22222222-2222-4222-8222-222222222222";
const LOCAL = "33333333-3333-4333-8333-333333333333";

describe("o endereço antigo da lista por tipo vira a lista única", () => {
  it("sem filtro, só o tipo", () => {
    expect(enderecoNovoDaLista("extintor", {})).toBe(
      "/equipamentos?tipo=extintor",
    );
  });

  it("leva os filtros antigos, com os nomes novos", () => {
    expect(
      enderecoNovoDaLista("hidrante", {
        unidade: UNIDADE,
        edificacao: PREDIO,
        local: LOCAL,
        situacao: "retirado",
        prazo: "vencido",
      }),
    ).toBe(
      `/equipamentos?tipo=hidrante&unidade=${UNIDADE}&predio=${PREDIO}&local=${LOCAL}&situacao=retirado&aba=vencido`,
    );
  });

  it("o que não é id nem está na lista fechada some, sem erro", () => {
    expect(
      enderecoNovoDaLista("extintor", {
        unidade: "1 or 1=1",
        edificacao: ["x", PREDIO],
        situacao: "apagado",
        prazo: "<script>",
        item: PREDIO,
        pagina: "9",
        ordem: "codigo",
      }),
    ).toBe("/equipamentos?tipo=extintor");
  });
});

describe("o desvio da lista por tipo começa pela sessão", () => {
  const ir = (tipo: string, busca: Record<string, string> = {}) =>
    irParaALista(Promise.resolve({ tipo }), Promise.resolve(busca)).catch(
      () => {},
    );

  beforeEach(() => {
    chamadas.length = 0;
    sessao.entrou = true;
  });

  it("obtém a sessão antes de desviar para a lista com o tipo", async () => {
    await ir("extintores", { prazo: "vencido" });
    expect(chamadas).toEqual([
      "sessao",
      "/equipamentos?tipo=extintor&aba=vencido",
    ]);
  });

  it("o que não é tipo dá 404, mas só para quem entrou", async () => {
    await ir("nao-existe");
    expect(chamadas).toEqual(["sessao", "404"]);
  });

  it("sem sessão não diz se o tipo existe, nem lê o endereço", async () => {
    sessao.entrou = false;
    for (const tipo of ["extintores", "nao-existe"]) {
      chamadas.length = 0;
      const parametros = Promise.resolve({ tipo });
      const busca = Promise.resolve({});
      // Esperar uma promessa é chamar o `then` dela.
      const lidos = [vi.spyOn(parametros, "then"), vi.spyOn(busca, "then")];
      await irParaALista(parametros, busca).catch(() => {});
      expect(chamadas).toEqual(["sessao"]);
      for (const lido of lidos) expect(lido).not.toHaveBeenCalled();
    }
  });
});
