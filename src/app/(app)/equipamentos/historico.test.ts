import { describe, expect, it } from "vitest";
import { frasesDoEvento } from "./historico";
import { textoDoPrazo } from "./textos";

describe("histórico do equipamento", () => {
  it("diz o serviço, quando e por quem", () => {
    expect(
      frasesDoEvento("servico", {
        empresa: "Extintores Minas",
        servicos: [{ prazo: "recarga", feitoEm: "2026-03-10" }],
      }),
    ).toEqual(["Recarga feita em 10/03/2026, por Extintores Minas."]);
  });

  it("mostra o lugar como era no dia", () => {
    const de = { edificacao: "Prédio", caminho: ["Térreo"] };
    const para = { edificacao: "Prédio", caminho: ["1º andar", "Copa"] };
    expect(frasesDoEvento("movido", { de, para })).toEqual([
      "Movido de Prédio › Térreo para Prédio › 1º andar › Copa.",
    ]);
  });

  it("diz o resultado da inspeção e o nome dos problemas", () => {
    expect(
      frasesDoEvento("inspecionado", { problemas: ["Lacre rompido"] }),
    ).toEqual(["Inspecionado: 1 item não conforme.", "Lacre rompido."]);
    expect(
      frasesDoEvento("inspecionado_de_novo", {
        problemas: [],
        substituida: "2026-12-05T12:00:00Z",
      }),
    ).toEqual([
      "Inspecionado de novo: conforme.",
      "A inspeção de 05/12/2026 foi substituída.",
    ]);
  });

  it("diz o que faltou e o que virou não-conformidade", () => {
    expect(frasesDoEvento("sem_acesso", { motivo: "porta_trancada" })).toEqual([
      "Sem acesso: porta trancada.",
    ]);
    expect(frasesDoEvento("nao_inspecionado", { mes: "2026-11" })).toEqual([
      "Não foi inspecionado em novembro de 2026.",
    ]);
    expect(
      frasesDoEvento("nc_aberta", { numero: 12, problema: "Lacre rompido" }),
    ).toEqual(["Não-conformidade nº 12 aberta: lacre rompido."]);
  });

  it("de quem não pode ver, só diz que houve", () => {
    const oculto = { oculto: true };
    expect(frasesDoEvento("inspecionado", oculto)).toEqual([
      "Houve uma inspeção.",
    ]);
    for (const acao of ["nao_inspecionado", "sem_acesso"]) {
      expect(frasesDoEvento(acao, oculto)).toEqual([
        "Houve um registro de ronda.",
      ]);
    }
    expect(frasesDoEvento("nc_aberta", oculto)).toEqual([
      "Houve uma não-conformidade.",
    ]);
  });

  it("não quebra com o que não conhece", () => {
    expect(frasesDoEvento("outra_coisa", null)).toEqual(["Alterado."]);
  });
});

describe("etiqueta de prazo", () => {
  it("diz só o tempo", () => {
    expect(textoDoPrazo("vencido", -12)).toBe("Vencido há 12 dias");
    expect(textoDoPrazo("vencido", -1)).toBe("Vencido há 1 dia");
    expect(textoDoPrazo("breve", 0)).toBe("Vence hoje");
    expect(textoDoPrazo("breve", 1)).toBe("Vence amanhã");
    expect(textoDoPrazo("sem_data", null)).toBe("Sem data");
  });
});
