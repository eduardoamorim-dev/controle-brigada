import { describe, expect, it } from "vitest";
import {
  enderecoDaLista,
  LISTA_SEM_FILTRO,
  lerEstadoDaLista,
} from "./endereco-da-lista";
import { lerOrdem } from "./regras";

const ID = "3f2c1a9e-7b4d-4c1e-9a6f-0d2b8e5c7a11";
const OUTRO = "9d1e2f3a-4b5c-4d6e-8f70-1a2b3c4d5e6f";

describe("lerEstadoDaLista", () => {
  it("sem nada, é a lista sem filtro", () => {
    expect(lerEstadoDaLista({})).toEqual(LISTA_SEM_FILTRO);
  });

  it("lê cada parte do endereço", () => {
    expect(
      lerEstadoDaLista({
        tipo: "extintor",
        unidade: ID,
        predio: OUTRO,
        local: ID,
        situacao: "manutencao",
        aba: "vencido",
        ordem: "prazo",
        sentido: "desc",
        pagina: "3",
        item: OUTRO,
      }),
    ).toEqual({
      tipo: "extintor",
      unidadeId: ID,
      edificacaoId: OUTRO,
      localId: ID,
      situacao: "manutencao",
      aba: "vencido",
      ordem: { por: "prazo", sentido: "desc" },
      pagina: 2,
      item: OUTRO,
    });
  });

  it("ignora o que vem torto, sem erro", () => {
    expect(
      lerEstadoDaLista({
        tipo: "foguete",
        unidade: "1 or 1=1",
        predio: "",
        local: "../..",
        situacao: "sumiu",
        aba: "ontem",
        ordem: "senha",
        sentido: "desc",
        pagina: "-4",
        item: "x",
      }),
    ).toEqual(LISTA_SEM_FILTRO);
    for (const pagina of [
      "0",
      "1.5",
      "abc",
      "",
      "1e9999",
      "1e3",
      "0x10",
      " 2",
      "+2",
      "9999999999",
    ]) {
      expect(lerEstadoDaLista({ pagina }).pagina).toBe(0);
    }
    expect(lerEstadoDaLista({ pagina: "999999999" }).pagina).toBe(100_000);
    expect(lerEstadoDaLista({ pagina: "007" }).pagina).toBe(6);
  });

  it("sentido só vale com coluna, e o que não for desc é asc", () => {
    expect(lerEstadoDaLista({ sentido: "desc" }).ordem).toBeNull();
    expect(lerEstadoDaLista({ ordem: "codigo", sentido: "x" }).ordem).toEqual({
      por: "codigo",
      sentido: "asc",
    });
  });

  it("com a chave repetida, vale a primeira", () => {
    expect(lerEstadoDaLista({ tipo: ["hidrante", "extintor"] }).tipo).toBe(
      "hidrante",
    );
  });

  it("põe o id em minúsculas", () => {
    expect(lerEstadoDaLista({ item: ID.toUpperCase() }).item).toBe(ID);
  });
});

describe("enderecoDaLista", () => {
  it("sem filtro, é o endereço limpo", () => {
    expect(enderecoDaLista({})).toBe("/equipamentos");
    expect(enderecoDaLista(LISTA_SEM_FILTRO)).toBe("/equipamentos");
  });

  it("escreve só o que foge do padrão, sempre na mesma ordem", () => {
    expect(
      enderecoDaLista({
        item: ID,
        pagina: 1,
        ordem: { por: "inspecao", sentido: "asc" },
        aba: "breve",
        tipo: "alarme",
      }),
    ).toBe(
      `/equipamentos?tipo=alarme&aba=breve&ordem=inspecao&pagina=2&item=${ID}`,
    );
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    const estado = {
      ...LISTA_SEM_FILTRO,
      tipo: "sinalizacao" as const,
      edificacaoId: ID,
      situacao: "retirado" as const,
      aba: "sem_prazo" as const,
      ordem: { por: "predio" as const, sentido: "desc" as const },
      pagina: 4,
      item: OUTRO,
    };
    const endereco = new URL(enderecoDaLista(estado), "http://x");
    expect(lerEstadoDaLista(Object.fromEntries(endereco.searchParams))).toEqual(
      estado,
    );
  });
});

describe("lerOrdem", () => {
  it("aceita só as colunas da lista", () => {
    expect(lerOrdem({ por: "prazo", sentido: "desc" })).toEqual({
      por: "prazo",
      sentido: "desc",
    });
    expect(lerOrdem({ por: "codigo" })).toEqual({
      por: "codigo",
      sentido: "asc",
    });
    for (const torta of [
      null,
      undefined,
      "prazo",
      {},
      { por: "senha" },
      { por: "1; drop table" },
    ]) {
      expect(lerOrdem(torta)).toBeNull();
    }
  });
});
