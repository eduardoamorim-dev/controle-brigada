import { describe, expect, it } from "vitest";
import {
  alertas,
  type Fontes,
  filtrar,
  numerosDosAlertas,
  type PrazoEmAlerta,
} from "./regras";

const HOJE = "2026-12-24";
const fontes: Fontes = {
  prazos: [],
  ncs: [],
  rondas: [],
  justificativas: [],
  problemas: [],
};
const prazo = (
  codigo: string,
  resto: Partial<PrazoEmAlerta>,
): PrazoEmAlerta => ({
  equipamentoId: codigo,
  codigo,
  ordem: codigo,
  tipo: "extintor",
  descricao: "Pó ABC, 6 kg",
  localId: "l",
  unidadeId: "u",
  edificacaoId: "e",
  vencido: null,
  breve: null,
  semData: [],
  ...resto,
});
const nc = {
  id: "n",
  numero: 1,
  titulo: "Lacre",
  responsavelId: null,
  equipamentoId: "q",
  codigo: "EXT-009",
  tipo: "extintor" as const,
  localId: "l",
  unidadeId: "u",
  edificacaoId: "e",
};

describe("alertas", () => {
  const lista = alertas(
    {
      ...fontes,
      prazos: [
        prazo("A", {
          vencido: { prazo: "recarga", venceEm: "2026-12-01" },
          breve: { prazo: "teste_hidrostatico", venceEm: "2027-01-02" },
        }),
        prazo("B", { breve: { prazo: "recarga", venceEm: "2026-12-30" } }),
        prazo("C", { semData: ["recarga"] }),
      ],
      ncs: [
        { ...nc, id: "atrasada", gravidade: "baixa", prazo: "2026-12-20" },
        { ...nc, id: "grave", gravidade: "alta", prazo: "2026-12-30" },
        // Nem atrasada nem grave: não é alerta.
        { ...nc, id: "outra", gravidade: "media", prazo: "2026-12-30" },
      ],
      rondas: [
        {
          rondaId: "r",
          tipo: "hidrante",
          unidadeId: "u",
          unidade: "Matriz",
          total: 10,
          resolvidos: 2,
          fazerAte: "2026-12-20",
          atrasada: true,
          diasParaFechar: 7,
        },
      ],
    },
    HOJE,
  );
  const chaves = (l: typeof lista) => l.map((a) => a.chave);

  it("cada coisa uma vez, no primeiro grupo em que cabe", () => {
    expect(chaves(filtrar(lista, {}))).toEqual([
      "prazo:A",
      "nc:atrasada",
      "ronda:r",
      "nc:grave",
      "prazo:B",
      "prazo:C",
    ]);
  });

  it("com Quando, vem tudo o que combina, em um grupo só", () => {
    const proximos = filtrar(lista, { quando: "proximos" });
    expect(chaves(proximos)).toEqual(["prazo:B", "prazo:A"]);
    expect(new Set(proximos.map((a) => a.grupo))).toEqual(
      new Set(["proximos"]),
    );
  });

  it("os números do alto", () => {
    expect(numerosDosAlertas(lista)).toEqual({
      vencidos: 1,
      atrasados: 2,
      proximos: 2,
    });
  });
});
