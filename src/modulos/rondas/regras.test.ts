import { describe, expect, it } from "vitest";
import { TIPOS } from "@/modulos/equipamentos/regras";
import { itensQueValem, MODELOS, problemaDoChecklist } from "./checklists";
import {
  depoisDe,
  fazerAte,
  hojeDasRondas,
  primeiroMesValido,
  rondaAberta,
  situacaoDaRonda,
  temRondaNoMes,
} from "./regras";

describe("mês da ronda", () => {
  it("vira às 2h do dia 1º em Brasília", () => {
    expect(hojeDasRondas(new Date("2027-01-01T04:59:00Z"))).toBe("2026-12-31");
    expect(hojeDasRondas(new Date("2027-01-01T05:00:00Z"))).toBe("2027-01-01");
  });

  it("repete a cada 1, 2, 3, 6 meses ou uma vez", () => {
    const tem = (repeticao: number, mes: string) =>
      temRondaNoMes({ mesInicial: "2026-11", repeticao }, mes);
    expect(tem(1, "2026-10")).toBe(false);
    expect(tem(1, "2027-04")).toBe(true);
    expect([tem(2, "2026-12"), tem(2, "2027-01")]).toEqual([false, true]);
    expect([tem(3, "2027-02"), tem(6, "2027-05")]).toEqual([true, true]);
    expect([tem(0, "2026-11"), tem(0, "2026-12")]).toEqual([true, false]);
  });

  it("faz até o último dia ou o dia escolhido", () => {
    expect(fazerAte("2028-02", null)).toBe("2028-02-29");
    expect(fazerAte("2026-12", 5)).toBe("2026-12-05");
    expect(primeiroMesValido("2026-12", 5, "2026-12-24")).toBe("2027-01");
    expect(primeiroMesValido("2026-12", null, "2026-12-24")).toBe("2026-12");
  });

  it("a situação sai das contagens e do calendário", () => {
    const ronda = {
      mes: "2026-12",
      fechadaEm: null,
      fazerAte: "2026-12-31",
    };
    const de = (resolvidos: number, hoje: string) =>
      situacaoDaRonda(ronda, { total: 4, resolvidos }, hoje).situacao;
    expect(de(0, "2026-12-10")).toBe("nao_comecou");
    expect(de(1, "2026-12-10")).toBe("em_andamento");
    expect(de(1, "2026-12-24")).toBe("perto_do_fim");
    expect(de(4, "2027-02-01")).toBe("concluida");
    // Mês virado e ainda sem a tarefa das 2h.
    expect(de(1, "2027-01-01")).toBe("incompleta");
    expect(rondaAberta(ronda, "2027-01-01")).toBe(false);
    expect(
      situacaoDaRonda(
        { ...ronda, fazerAte: "2026-12-05" },
        { total: 4, resolvidos: 0 },
        "2026-12-08",
      ),
    ).toEqual({ situacao: "atrasada", dias: -3 });
  });
});

describe("não-conformidade", () => {
  it("só muda de situação pelos caminhos da tabela", () => {
    expect(depoisDe("aberta", "definir_responsavel")).toBe("em_atendimento");
    expect(depoisDe("aberta", "concluir")).toBe("concluida");
    expect(depoisDe("aberta", "reabrir")).toBeNull();
    expect(depoisDe("concluida", "contar")).toBeNull();
    expect(depoisDe("concluida", "reabrir")).toBe("em_atendimento");
    expect(depoisDe("em_atendimento", "mudar_prazo")).toBe("em_atendimento");
  });
});

describe("checklists de partida", () => {
  const ids = (atributos: Record<string, string | number>) =>
    itensQueValem(MODELOS.extintor, atributos).map((i) => i.id);

  it("os seis podem ser publicados como estão", () => {
    for (const tipo of TIPOS) {
      expect(problemaDoChecklist(tipo, MODELOS[tipo]), tipo).toBeNull();
    }
  });

  it("não pergunta do ponteiro ao CO₂ nem das rodas ao portátil", () => {
    const co2 = ids({ agente: "co2", montagem: "portatil" });
    expect(co2).not.toContain("ext-ponteiro");
    expect(co2).not.toContain("ext-rodas");
    expect(ids({ agente: "po_abc", montagem: "rodas" })).toHaveLength(10);
  });

  it("sem saber se tem, pergunta", () => {
    const hid = (a: Record<string, string | number>) =>
      itensQueValem(MODELOS.hidrante, a).map((i) => i.id);
    expect(hid({ tipo: "parede", mangueiras: 0 })).not.toContain("hid-ensaio");
    expect(hid({ tipo: "parede", mangueiras: 2 })).toContain("hid-ensaio");
    expect(hid({ tipo: "parede", mangueiras: 0 })).toContain("hid-abrigo");
    expect(
      hid({ tipo: "parede", mangueiras: 0, abrigo: "nao_tem" }),
    ).not.toContain("hid-abrigo");
  });

  it("recusa publicar o que deixa um equipamento sem pergunta", () => {
    const soRodas = MODELOS.extintor.filter((i) => i.id === "ext-rodas");
    expect(problemaDoChecklist("extintor", soRodas)).toMatch("Nenhuma");
    expect(problemaDoChecklist("extintor", [])).toMatch("de 1 a 30");
  });
});
