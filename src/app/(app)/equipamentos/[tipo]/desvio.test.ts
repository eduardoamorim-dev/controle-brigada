import { describe, expect, it } from "vitest";
import { enderecoNovoDaLista } from "./desvio";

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
