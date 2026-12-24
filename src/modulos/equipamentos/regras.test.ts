import { describe, expect, it } from "vitest";
import { lerAtributos } from "./atributos";
import {
  avisosDaRecarga,
  chaveDoCodigo,
  conferirDatas,
  faixaDeCodigos,
  hojeEmBrasilia,
  marcarJunto,
  ordemDoCodigo,
  prazosDe,
  recadoDoCadastro,
  recadoDoServico,
  situacaoDoPrazo,
  sugerirVencimento,
} from "./regras";

describe("prazos", () => {
  it("cada tipo tem os seus", () => {
    expect(prazosDe("extintor", { agente: "po_abc" })).toEqual([
      "recarga",
      "teste_hidrostatico",
    ]);
    expect(prazosDe("extintor", { agente: "co2" })).toContain("inspecao_co2");
    expect(prazosDe("hidrante", { mangueiras: 0 })).toEqual([]);
    expect(prazosDe("hidrante", { mangueiras: 2 })).toEqual([
      "ensaio_mangueira",
    ]);
    expect(prazosDe("alarme", { tipo: "fumaca" })).toEqual([]);
    expect(prazosDe("sinalizacao", {})).toEqual([]);
  });

  it("sugere a data, sem passar do fim do mês", () => {
    expect(sugerirVencimento("recarga", "2026-03-10")).toBe("2027-03-10");
    expect(sugerirVencimento("recarga", "2028-02-29")).toBe("2029-02-28");
    expect(sugerirVencimento("inspecao_co2", "2026-08-31")).toBe("2027-02-28");
    expect(sugerirVencimento("bateria", "2026-03-10")).toBeNull();
  });

  it("vencido, vence em 30 dias, em dia e sem data", () => {
    const hoje = "2026-12-23";
    expect(situacaoDoPrazo("2026-12-22", hoje)).toBe("vencido");
    expect(situacaoDoPrazo("2026-12-23", hoje)).toBe("breve");
    expect(situacaoDoPrazo("2027-01-22", hoje)).toBe("breve");
    expect(situacaoDoPrazo("2027-01-23", hoje)).toBe("em_dia");
    expect(situacaoDoPrazo(null, hoje)).toBe("sem_data");
  });

  it("o dia vira em Brasília, não em UTC", () => {
    expect(hojeEmBrasilia(new Date("2026-12-23T02:59:00Z"))).toBe("2026-12-22");
    expect(hojeEmBrasilia(new Date("2026-12-23T03:00:00Z"))).toBe("2026-12-23");
  });

  it("recusa datas que não fazem sentido", () => {
    const hoje = "2026-12-23";
    const de = (feitoEm: string | null, venceEm: string | null) =>
      conferirDatas("teste_hidrostatico", { feitoEm, venceEm }, hoje)?.mensagem;
    expect(de("2026-12-24", null)).toBe("Esta data ainda não chegou.");
    expect(de("2026-02-31", null)).toBe("Data inválida.");
    expect(de("2026-01-10", "2026-01-10")).toMatch("depois");
    expect(de("2026-01-10", "2031-01-11")).toMatch("5 anos");
    expect(de("2026-01-10", "2031-01-10")).toBeUndefined();
    expect(de(null, "2029-05-01")).toBeUndefined();
  });
});

describe("códigos", () => {
  it("faz a faixa mantendo os zeros", () => {
    expect(faixaDeCodigos("EXT-009", 3)).toEqual([
      "EXT-009",
      "EXT-010",
      "EXT-011",
    ]);
    expect(faixaDeCodigos("PORTARIA", 2)).toBeNull();
    expect(faixaDeCodigos("PORTARIA", 1)).toEqual(["PORTARIA"]);
    expect(faixaDeCodigos(`${"A".repeat(29)}9`, 2)).toBeNull();
  });

  it("ordena 9 antes de 10, sem olhar maiúscula", () => {
    expect(ordemDoCodigo("ext-9") < ordemDoCodigo("EXT-10")).toBe(true);
    expect(chaveDoCodigo("ext-9")).toBe("EXT-9");
  });
});

describe("campos do tipo", () => {
  it("lê vírgula, descarta o vazio e o desconhecido", () => {
    const lido = lerAtributos("extintor", {
      agente: "po_abc",
      carga: "4,5",
      selo: "  ",
      intruso: "x",
    });
    expect(lido).toEqual({
      atributos: { agente: "po_abc", carga: 4.5, montagem: "portatil" },
    });
  });

  it("diz o campo que falta", () => {
    expect(lerAtributos("extintor", { agente: "co2" })).toMatchObject({
      campo: "carga",
    });
    expect(lerAtributos("hidrante", { tipo: "parede" })).toMatchObject({
      campo: "mangueiras",
    });
  });

  it("sem mangueira não guarda o que é dela", () => {
    expect(
      lerAtributos("hidrante", {
        tipo: "parede",
        mangueiras: "0",
        comprimento: "15",
      }),
    ).toEqual({ atributos: { tipo: "parede", mangueiras: 0 } });
  });
});

describe("avisos e recados", () => {
  it("o que o serviço maior marca junto", () => {
    expect(marcarJunto("teste_hidrostatico")).toEqual([
      "recarga",
      "inspecao_co2",
    ]);
    expect(marcarJunto("recarga")).toEqual(["inspecao_co2"]);
    expect(marcarJunto("bateria")).toEqual([]);
  });

  it("avisa da recarga sem recusar", () => {
    const de = (venceEm: string, extra = {}) =>
      avisosDaRecarga({ feitoEm: "2026-01-10", venceEm, ...extra });
    expect(de("2027-01-09")).toEqual([]);
    expect(de("2027-01-11")).toEqual([expect.stringContaining("12 meses")]);
    expect(
      de("2027-01-09", { agente: "co2", testeVenceEm: "2027-01-01" }),
    ).toEqual([expect.stringContaining("teste hidrostático")]);
    expect(de("2027-01-10", { cadastro: true })).toEqual([
      expect.stringContaining("garantia"),
    ]);
  });

  it("os recados são os da especificação", () => {
    expect(recadoDoCadastro("extintor", 12)).toBe("12 extintores adicionados.");
    expect(recadoDoCadastro("iluminacao", 1)).toBe("1 luminária adicionada.");
    expect(recadoDoCadastro("sinalizacao", 5)).toBe("5 placas adicionadas.");
    expect(recadoDoCadastro("alarme", 1)).toBe("1 aparelho adicionado.");
    expect(recadoDoCadastro("alarme", 5)).toBe("5 aparelhos adicionados.");
    expect(recadoDoCadastro("rota", 1, "porta")).toBe("1 porta adicionada.");
    expect(recadoDoCadastro("rota", 5, "escada")).toBe("5 rotas adicionadas.");
    // Sem a escolha, o nome do tipo.
    expect(recadoDoCadastro("rota", 2)).toBe("2 portas e rotas adicionadas.");
    expect(
      recadoDoServico([
        { prazo: "inspecao_co2", venceEm: "2027-06-01" },
        { prazo: "recarga", venceEm: "2027-12-23" },
      ]),
    ).toBe("Serviço registrado. A recarga vence em 23/12/2027.");
  });
});
