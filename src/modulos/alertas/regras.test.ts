import { describe, expect, it } from "vitest";
import {
  alertas,
  alertasDeTreinamento,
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
      justificativasEsperando: 0,
      problemasSemDecisao: 0,
      gravesNoPrazo: 1,
    });
  });
});

describe("certificados", () => {
  const certificado = (nome: string, venceEm: string, vencido: boolean) => ({
    membroId: nome,
    nome,
    tipoId: "t",
    curso: "Brigada",
    venceEm,
    vencido,
    treinamentoId: null,
  });
  const lista = alertasDeTreinamento([
    certificado("Bia", "2027-01-10", false),
    certificado("Ana", "2026-12-01", true),
    certificado("Caio", "2026-12-01", true),
  ]);

  it("vencido passa, a vencer é dos próximos, e contam como vencimento", () => {
    expect(lista.map((a) => [a.chave, a.assunto, a.grupo, a.quando])).toEqual([
      ["treinamento:Bia:t", "treinamentos", "proximos", ["proximos"]],
      ["treinamento:Ana:t", "treinamentos", "passou", ["passou"]],
      ["treinamento:Caio:t", "treinamentos", "passou", ["passou"]],
    ]);
    expect(numerosDosAlertas(lista)).toEqual({
      vencidos: 2,
      atrasados: 0,
      proximos: 1,
      justificativasEsperando: 0,
      problemasSemDecisao: 0,
      gravesNoPrazo: 0,
    });
  });

  it("entram na ordem dos outros: grupo, data, nome", () => {
    const com = [
      ...lista,
      ...alertas(
        {
          ...fontes,
          prazos: [
            prazo("E-1", {
              vencido: { prazo: "recarga", venceEm: "2026-12-10" },
            }),
          ],
        },
        HOJE,
      ),
    ];
    expect(filtrar(com, {}).map((a) => a.chave)).toEqual([
      "treinamento:Ana:t",
      "treinamento:Caio:t",
      "prazo:E-1",
      "treinamento:Bia:t",
    ]);
    expect(
      filtrar(com, { assunto: "treinamentos", quando: "passou" }),
    ).toHaveLength(2);
  });
});
