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
      lugar: null,
      porLugar: false,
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
      lugar: null,
      porLugar: false,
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

describe("o recorte exato de lugar no endereço", () => {
  it("lê os três valores e ignora o resto", () => {
    expect(lerEstadoDePessoas({ lugar: "empresa" }).lugar).toBe("empresa");
    expect(lerEstadoDePessoas({ lugar: "unidade", unidade: ID }).lugar).toBe(
      "unidade",
    );
    expect(lerEstadoDePessoas({ lugar: "predio", predio: ID }).lugar).toBe(
      "predio",
    );
    for (const torto of ["", "1", "EMPRESA", "local", "exato", "true"]) {
      expect(lerEstadoDePessoas({ lugar: torto }).lugar).toBeNull();
    }
  });

  it("fecha o que não combina, na leitura e na escrita", () => {
    // Empresa inteira não leva unidade nem prédio.
    expect(
      lerEstadoDePessoas({ lugar: "empresa", unidade: ID, predio: OUTRO }),
    ).toMatchObject({ lugar: "empresa", unidadeId: null, edificacaoId: null });
    expect(
      enderecoDePessoas({
        lugar: "empresa",
        unidadeId: ID,
        edificacaoId: OUTRO,
      }),
    ).toBe("/pessoas?lugar=empresa");
    // A unidade em si não leva prédio.
    expect(
      lerEstadoDePessoas({ lugar: "unidade", unidade: ID, predio: OUTRO }),
    ).toMatchObject({ lugar: "unidade", unidadeId: ID, edificacaoId: null });
    expect(
      enderecoDePessoas({
        lugar: "unidade",
        unidadeId: ID,
        edificacaoId: OUTRO,
      }),
    ).toBe(`/pessoas?unidade=${ID}&lugar=unidade`);
    // Sem o lugar que pede, o recorte não vale e o filtro comum fica.
    expect(
      lerEstadoDePessoas({ lugar: "unidade", predio: OUTRO }),
    ).toMatchObject({ lugar: null, edificacaoId: OUTRO });
    expect(lerEstadoDePessoas({ lugar: "unidade", unidade: "x" }).lugar).toBe(
      null,
    );
    expect(lerEstadoDePessoas({ lugar: "predio", unidade: ID })).toMatchObject({
      lugar: null,
      unidadeId: ID,
    });
    expect(enderecoDePessoas({ lugar: "unidade" })).toBe("/pessoas");
    expect(enderecoDePessoas({ lugar: "predio", unidadeId: ID })).toBe(
      `/pessoas?unidade=${ID}`,
    );
    // O prédio fica com a unidade, se veio.
    expect(
      enderecoDePessoas({
        aba: "brigada",
        lugar: "predio",
        unidadeId: ID,
        edificacaoId: OUTRO,
        cargoId: ID,
      }),
    ).toBe(
      `/pessoas?aba=brigada&unidade=${ID}&predio=${OUTRO}&cargo=${ID}&lugar=predio`,
    );
  });

  it("chega à consulta e volta igual pelo endereço", () => {
    const estado = lerEstadoDePessoas({
      aba: "brigada",
      lugar: "unidade",
      unidade: ID,
      cargo: OUTRO,
    });
    expect(filtrosDePessoas(estado)).toMatchObject({
      aba: "brigada",
      lugar: "unidade",
      unidadeId: ID,
      edificacaoId: undefined,
      cargoId: OUTRO,
    });
    expect(filtrosDePessoas(PESSOAS_SEM_FILTRO).lugar).toBeUndefined();
    const endereco = new URL(enderecoDePessoas(estado), "http://x");
    expect(
      lerEstadoDePessoas(Object.fromEntries(endereco.searchParams)),
    ).toEqual(estado);
  });
});

describe("a janela Por lugar no endereço", () => {
  it("lê e escreve ?por-lugar=1, e só esse valor", () => {
    expect(lerEstadoDePessoas({ "por-lugar": "1" }).porLugar).toBe(true);
    for (const torto of ["", "0", "2", "true", "sim", "01"]) {
      expect(lerEstadoDePessoas({ "por-lugar": torto }).porLugar).toBe(false);
    }
    expect(enderecoDePessoas({ aba: "brigada", porLugar: true })).toBe(
      "/pessoas?aba=brigada&por-lugar=1",
    );
    expect(enderecoDePessoas({ porLugar: false })).toBe("/pessoas");
    // Não é filtro da lista.
    expect(filtrosDePessoas({ ...PESSOAS_SEM_FILTRO, porLugar: true })).toEqual(
      filtrosDePessoas(PESSOAS_SEM_FILTRO),
    );
  });

  it("só uma janela mora no endereço: pessoa, depois adicionar, depois por lugar", () => {
    expect(
      lerEstadoDePessoas({ "por-lugar": "1", adicionar: "uma", pessoa: ID }),
    ).toMatchObject({ pessoa: ID, adicionar: null, porLugar: false });
    expect(
      lerEstadoDePessoas({ "por-lugar": "1", adicionar: "uma" }),
    ).toMatchObject({ pessoa: null, adicionar: "uma", porLugar: false });
    expect(lerEstadoDePessoas({ "por-lugar": "1", pessoa: ID }).porLugar).toBe(
      false,
    );
    expect(
      enderecoDePessoas({ porLugar: true, adicionar: "uma", pessoa: ID }),
    ).toBe(`/pessoas?pessoa=${ID}`);
    expect(enderecoDePessoas({ porLugar: true, adicionar: "uma" })).toBe(
      "/pessoas?adicionar=uma",
    );
    // Pessoa torta não é janela aberta.
    expect(lerEstadoDePessoas({ "por-lugar": "1", pessoa: "x" }).porLugar).toBe(
      true,
    );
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
      lugar: null,
      porLugar: false,
    };
    const endereco = new URL(enderecoDePessoas(estado), "http://x");
    expect(
      lerEstadoDePessoas(Object.fromEntries(endereco.searchParams)),
    ).toEqual(estado);
  });
});
