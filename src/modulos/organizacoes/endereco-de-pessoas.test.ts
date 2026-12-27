import { describe, expect, it } from "vitest";
import {
  enderecoDePessoas,
  filtrosDePessoas,
  lerEstadoDePessoas,
  PESSOAS_SEM_FILTRO,
} from "./endereco-de-pessoas";

const ID = "3f2c1a9e-7b4d-4c1e-9a6f-0d2b8e5c7a11";
const OUTRO = "9d1e2f3a-4b5c-4d6e-8f70-1a2b3c4d5e6f";

describe("lerEstadoDePessoas", () => {
  it("sem nada, é a lista sem filtro", () => {
    expect(lerEstadoDePessoas({})).toEqual(PESSOAS_SEM_FILTRO);
  });

  it("lê cada parte do endereço", () => {
    expect(
      lerEstadoDePessoas({
        aba: "treinamento",
        busca: "  Ana   Lima ",
        situacao: "aguardando-senha",
        unidade: ID,
        predio: OUTRO,
        cargo: ID,
        pagina: "3",
        pessoa: OUTRO.toUpperCase(),
      }),
    ).toEqual({
      aba: "treinamento",
      busca: "Ana Lima",
      situacao: "aguardando-senha",
      unidadeId: ID,
      edificacaoId: OUTRO,
      cargoId: ID,
      pagina: 2,
      pessoa: OUTRO,
      adicionar: null,
    });
  });

  it("ignora o que vem torto, sem erro", () => {
    expect(
      lerEstadoDePessoas({
        aba: "constructor",
        busca: "a",
        situacao: "toString",
        unidade: "1 or 1=1",
        predio: "",
        cargo: "../..",
        pagina: "-4",
        pessoa: "x",
        adicionar: "varias",
      }),
    ).toEqual(PESSOAS_SEM_FILTRO);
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
      expect(lerEstadoDePessoas({ pagina }).pagina).toBe(0);
    }
    expect(lerEstadoDePessoas({ pagina: "999999999" }).pagina).toBe(100_000);
    expect(lerEstadoDePessoas({ pagina: "007" }).pagina).toBe(6);
    expect(lerEstadoDePessoas({ aba: ["convite", "brigada"] }).aba).toBe(
      "convite",
    );
  });
});

describe("o que protege o endereço", () => {
  it("tira os algarismos da busca: CPF digitado não vai para o endereço", () => {
    expect(lerEstadoDePessoas({ busca: "123.456.789-09" }).busca).toBe("");
    expect(lerEstadoDePessoas({ busca: "Ana 12345678909" }).busca).toBe("Ana");
    expect(enderecoDePessoas({ busca: "12345678909" })).toBe("/pessoas");
    expect(enderecoDePessoas({ busca: "Ana 123.456.789-09" })).toBe(
      "/pessoas?busca=Ana",
    );
    // Nome composto continua inteiro.
    expect(lerEstadoDePessoas({ busca: "Ana-Clara D'Ávila" }).busca).toBe(
      "Ana-Clara D'Ávila",
    );
  });

  it("aceita 'sem' no cargo, e mais nada que não seja id", () => {
    expect(lerEstadoDePessoas({ cargo: "sem" }).cargoId).toBe("sem");
    expect(lerEstadoDePessoas({ cargo: "SEM" }).cargoId).toBeNull();
    expect(enderecoDePessoas({ cargoId: "sem" })).toBe("/pessoas?cargo=sem");
  });
});

describe("filtrosDePessoas", () => {
  it("entrega o que a consulta recebe, sem a pessoa aberta", () => {
    expect(
      filtrosDePessoas({
        ...PESSOAS_SEM_FILTRO,
        cargoId: ID,
        pessoa: OUTRO,
        adicionar: "uma",
      }),
    ).toEqual({
      aba: "todas",
      busca: undefined,
      situacao: undefined,
      unidadeId: undefined,
      edificacaoId: undefined,
      cargoId: ID,
      pagina: 0,
    });
  });
});

describe("filtrosDePessoas, com tudo preenchido", () => {
  it("leva a situação e os outros filtros do endereço à consulta", () => {
    const estado = lerEstadoDePessoas({
      aba: "brigada",
      busca: "Ana",
      situacao: "atencao",
      unidade: ID,
      predio: OUTRO,
      cargo: "sem",
      pagina: "2",
    });
    expect(filtrosDePessoas(estado)).toEqual({
      aba: "brigada",
      busca: "Ana",
      situacao: "atencao",
      unidadeId: ID,
      edificacaoId: OUTRO,
      cargoId: "sem",
      pagina: 1,
    });
  });
});

describe("a janela de adicionar no endereço", () => {
  it("lê e escreve ?adicionar=uma, junto com os filtros", () => {
    expect(lerEstadoDePessoas({ adicionar: "uma" }).adicionar).toBe("uma");
    expect(lerEstadoDePessoas({ adicionar: ["uma", "x"] }).adicionar).toBe(
      "uma",
    );
    for (const torto of ["varias", "UMA", "1", "", "true"]) {
      expect(lerEstadoDePessoas({ adicionar: torto }).adicionar).toBeNull();
    }
    expect(enderecoDePessoas({ adicionar: "uma" })).toBe(
      "/pessoas?adicionar=uma",
    );
    expect(
      enderecoDePessoas({ aba: "convite", pagina: 1, adicionar: "uma" }),
    ).toBe("/pessoas?aba=convite&pagina=2&adicionar=uma");
    const estado = {
      ...PESSOAS_SEM_FILTRO,
      aba: "brigada" as const,
      situacao: "ativas" as const,
      adicionar: "uma" as const,
    };
    const endereco = new URL(enderecoDePessoas(estado), "http://x");
    expect(
      lerEstadoDePessoas(Object.fromEntries(endereco.searchParams)),
    ).toEqual(estado);
  });

  it("com a pessoa aberta junto, fica só a pessoa", () => {
    expect(lerEstadoDePessoas({ adicionar: "uma", pessoa: ID })).toMatchObject({
      pessoa: ID,
      adicionar: null,
    });
    expect(enderecoDePessoas({ adicionar: "uma", pessoa: ID })).toBe(
      `/pessoas?pessoa=${ID}`,
    );
    // Pessoa torta não é pessoa aberta: a janela de adicionar vale.
    expect(
      lerEstadoDePessoas({ adicionar: "uma", pessoa: "x" }).adicionar,
    ).toBe("uma");
  });
});

describe("enderecoDePessoas", () => {
  it("sem filtro, é o endereço limpo", () => {
    expect(enderecoDePessoas({})).toBe("/pessoas");
    expect(enderecoDePessoas(PESSOAS_SEM_FILTRO)).toBe("/pessoas");
  });

  it("escreve só o que foge do padrão, sempre na mesma ordem", () => {
    expect(
      enderecoDePessoas({
        pessoa: ID,
        pagina: 1,
        aba: "brigada",
        busca: "Ana",
      }),
    ).toBe(`/pessoas?aba=brigada&busca=Ana&pagina=2&pessoa=${ID}`);
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    const estado = {
      aba: "convite" as const,
      busca: "João da Silva",
      situacao: "atencao" as const,
      unidadeId: ID,
      edificacaoId: null,
      cargoId: OUTRO,
      pagina: 4,
      pessoa: ID,
      adicionar: null,
    };
    const endereco = new URL(enderecoDePessoas(estado), "http://x");
    expect(
      lerEstadoDePessoas(Object.fromEntries(endereco.searchParams)),
    ).toEqual(estado);
  });
});
