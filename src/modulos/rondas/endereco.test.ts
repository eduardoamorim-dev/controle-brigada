import { describe, expect, it } from "vitest";
import type { Tipo } from "@/modulos/equipamentos/regras";
import {
  enderecoDaRonda,
  enderecoDeRondas,
  enderecoNovoDeRondas,
  lerEstadoDaRonda,
  lerEstadoDeRondas,
  RONDA_SEM_FILTRO,
  RONDAS_SEM_FILTRO,
} from "./endereco";
import { FILTROS_DA_RONDA } from "./regras";

const ID = "3f2c1a9e-7b4d-4c1e-9a6f-0d2b8e5c7a11";
const OUTRO = "9d1e2f3a-4b5c-4d6e-8f70-1a2b3c4d5e6f";

/** Lê de volta o endereço montado. */
const busca = (endereco: string) =>
  Object.fromEntries(new URL(endereco, "http://x").searchParams);

// O que um endereço hostil pode trazer no lugar de um valor.
const HOSTIS = [
  "",
  " ",
  "x",
  "../..",
  "//exemplo.test",
  "javascript:alert(1)",
  "<script>",
  "' or 1=1 --",
  "__proto__",
  "constructor",
  "null",
  "undefined",
  "\u0000",
  ID.slice(0, 35),
  `${ID}x`,
  `${ID}/../${OUTRO}`,
];

describe("lerEstadoDeRondas", () => {
  it("sem nada, é a aba Rondas sem filtro", () => {
    expect(lerEstadoDeRondas({})).toEqual(RONDAS_SEM_FILTRO);
    expect(RONDAS_SEM_FILTRO).toEqual({
      aba: "rondas",
      mes: null,
      unidadeId: null,
      planejar: false,
      mudar: null,
      distribuir: null,
    });
  });

  it("lê as três abas, e o que não for aba é Rondas", () => {
    expect(lerEstadoDeRondas({ aba: "rondas" }).aba).toBe("rondas");
    expect(lerEstadoDeRondas({ aba: "programacao" }).aba).toBe("programacao");
    expect(lerEstadoDeRondas({ aba: "checklists" }).aba).toBe("checklists");
    expect(lerEstadoDeRondas({ aba: ["checklists", "rondas"] }).aba).toBe(
      "checklists",
    );
    for (const torto of [...HOSTIS, "Programacao", "programação", "planejar"]) {
      expect(lerEstadoDeRondas({ aba: torto }).aba).toBe("rondas");
    }
  });

  it("mês e unidade só na aba Rondas, e só no formato certo", () => {
    expect(
      lerEstadoDeRondas({ mes: "2026-03", unidade: ID.toUpperCase() }),
    ).toMatchObject({ mes: "2026-03", unidadeId: ID });
    for (const torto of [
      ...HOSTIS,
      "2026-13",
      "2026-00",
      "2026-3",
      "26-03",
      "2026-03-01",
      "2026/03",
      " 2026-03",
    ]) {
      expect(lerEstadoDeRondas({ mes: torto }).mes).toBeNull();
      expect(lerEstadoDeRondas({ unidade: torto }).unidadeId).toBeNull();
    }
    // Programação e Checklists não têm filtro hoje.
    for (const aba of ["programacao", "checklists"]) {
      expect(
        lerEstadoDeRondas({ aba, mes: "2026-03", unidade: ID }),
      ).toMatchObject({ aba, mes: null, unidadeId: null });
    }
  });

  it("planejar só com o valor 1, nas abas Rondas e Programação", () => {
    expect(lerEstadoDeRondas({ planejar: "1" }).planejar).toBe(true);
    expect(
      lerEstadoDeRondas({ aba: "programacao", planejar: "1" }).planejar,
    ).toBe(true);
    expect(
      lerEstadoDeRondas({ aba: "checklists", planejar: "1" }).planejar,
    ).toBe(false);
    for (const torto of [...HOSTIS, "0", "2", "true", "sim", "01"]) {
      expect(lerEstadoDeRondas({ planejar: torto }).planejar).toBe(false);
    }
  });

  it("mudar é um id, só na aba Programação, e vale mais que planejar", () => {
    expect(
      lerEstadoDeRondas({ aba: "programacao", mudar: ID.toUpperCase() }),
    ).toMatchObject({ mudar: ID, planejar: false });
    expect(
      lerEstadoDeRondas({ aba: "programacao", mudar: ID, planejar: "1" }),
    ).toMatchObject({ mudar: ID, planejar: false });
    // Fora da aba Programação não vale; aí o planejar pedido vale.
    expect(lerEstadoDeRondas({ mudar: ID, planejar: "1" })).toMatchObject({
      aba: "rondas",
      mudar: null,
      planejar: true,
    });
    expect(
      lerEstadoDeRondas({ aba: "checklists", mudar: ID }).mudar,
    ).toBeNull();
    for (const torto of HOSTIS) {
      expect(
        lerEstadoDeRondas({ aba: "programacao", mudar: torto }).mudar,
      ).toBeNull();
    }
  });

  it("a passagem para distribuir pede unidade e ao menos um tipo conhecido", () => {
    expect(
      lerEstadoDeRondas({ distribuir: ID, tipos: "extintor,alarme" })
        .distribuir,
    ).toEqual({ unidadeId: ID, tipos: ["extintor", "alarme"] });
    // Tipo desconhecido e repetido saem.
    expect(
      lerEstadoDeRondas({
        distribuir: ID,
        tipos: "extintor,<script>,extintor,foguete,,hidrante",
      }).distribuir,
    ).toEqual({ unidadeId: ID, tipos: ["extintor", "hidrante"] });
    expect(lerEstadoDeRondas({ distribuir: ID }).distribuir).toBeNull();
    expect(
      lerEstadoDeRondas({ distribuir: ID, tipos: "foguete" }).distribuir,
    ).toBeNull();
    expect(
      lerEstadoDeRondas({ distribuir: "1", tipos: "extintor" }).distribuir,
    ).toBeNull();
    // Só na aba Rondas.
    expect(
      lerEstadoDeRondas({
        aba: "programacao",
        distribuir: ID,
        tipos: "extintor",
      }).distribuir,
    ).toBeNull();
    for (const torto of HOSTIS) {
      expect(
        lerEstadoDeRondas({ distribuir: torto, tipos: "extintor" }).distribuir,
      ).toBeNull();
      expect(
        lerEstadoDeRondas({ distribuir: ID, tipos: torto }).distribuir,
      ).toBeNull();
    }
    // Uma lista enorme de tipos não vira trabalho.
    expect(
      lerEstadoDeRondas({
        distribuir: ID,
        tipos: `${"x,".repeat(50_000)}extintor`,
      }).distribuir,
    ).toBeNull();
  });
});

describe("enderecoDeRondas", () => {
  it("sem filtro, é o endereço limpo", () => {
    expect(enderecoDeRondas()).toBe("/rondas");
    expect(enderecoDeRondas(RONDAS_SEM_FILTRO)).toBe("/rondas");
    expect(enderecoDeRondas({ aba: "rondas" })).toBe("/rondas");
  });

  it("escreve só o que foge do padrão, sempre na mesma ordem", () => {
    expect(enderecoDeRondas({ aba: "programacao" })).toBe(
      "/rondas?aba=programacao",
    );
    expect(enderecoDeRondas({ aba: "checklists" })).toBe(
      "/rondas?aba=checklists",
    );
    expect(
      enderecoDeRondas({ planejar: true, unidadeId: ID, mes: "2026-03" }),
    ).toBe(`/rondas?mes=2026-03&unidade=${ID}&planejar=1`);
    expect(enderecoDeRondas({ aba: "programacao", mudar: ID })).toBe(
      `/rondas?aba=programacao&mudar=${ID}`,
    );
    expect(
      enderecoDeRondas({
        distribuir: { unidadeId: ID, tipos: ["extintor", "alarme"] },
      }),
    ).toBe(`/rondas?distribuir=${ID}&tipos=extintor%2Calarme`);
  });

  it("fecha na escrita o que o leitor fecharia", () => {
    expect(
      enderecoDeRondas({ aba: "checklists", mes: "2026-03", unidadeId: ID }),
    ).toBe("/rondas?aba=checklists");
    expect(
      enderecoDeRondas({ aba: "programacao", mudar: ID, planejar: true }),
    ).toBe(`/rondas?aba=programacao&mudar=${ID}`);
    expect(enderecoDeRondas({ mudar: ID })).toBe("/rondas");
    expect(enderecoDeRondas({ aba: "checklists", planejar: true })).toBe(
      "/rondas?aba=checklists",
    );
    for (const torto of HOSTIS) {
      expect(enderecoDeRondas({ mes: torto, unidadeId: torto })).toBe(
        "/rondas",
      );
      expect(enderecoDeRondas({ aba: "programacao", mudar: torto })).toBe(
        "/rondas?aba=programacao",
      );
      expect(
        enderecoDeRondas({
          distribuir: { unidadeId: torto, tipos: ["extintor"] },
        }),
      ).toBe("/rondas");
    }
  });

  it("tipo inventado não é escrito, mesmo que o estado o traga", () => {
    // O tipo do TypeScript não segura o que vem de fora: quem fecha é o
    // montador.
    const tipos = (lista: string[]) => lista as Tipo[];
    expect(
      enderecoDeRondas({
        distribuir: {
          unidadeId: ID,
          tipos: tipos([
            "extintor",
            "foguete",
            "<script>",
            "alarme",
            "extintor",
          ]),
        },
      }),
    ).toBe(`/rondas?distribuir=${ID}&tipos=extintor%2Calarme`);
    // Só inventados: a passagem inteira some.
    for (const inventados of [
      ["foguete"],
      ["<script>", "../.."],
      ["EXTINTOR"],
      ["extintor,alarme"],
      ["__proto__", "constructor"],
      [],
    ]) {
      expect(
        enderecoDeRondas({
          distribuir: { unidadeId: ID, tipos: tipos(inventados) },
        }),
      ).toBe("/rondas");
    }
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    for (const estado of [
      RONDAS_SEM_FILTRO,
      { ...RONDAS_SEM_FILTRO, mes: "2025-12", unidadeId: ID },
      { ...RONDAS_SEM_FILTRO, planejar: true },
      { ...RONDAS_SEM_FILTRO, aba: "programacao" as const, planejar: true },
      { ...RONDAS_SEM_FILTRO, aba: "programacao" as const, mudar: OUTRO },
      { ...RONDAS_SEM_FILTRO, aba: "checklists" as const },
      {
        ...RONDAS_SEM_FILTRO,
        mes: "2026-01",
        distribuir: {
          unidadeId: ID,
          tipos: ["hidrante" as const, "extintor" as const],
        },
      },
    ]) {
      expect(lerEstadoDeRondas(busca(enderecoDeRondas(estado)))).toEqual(
        estado,
      );
    }
  });
});

describe("lerEstadoDaRonda", () => {
  it("sem nada, é o que falta, sem pavimento escolhido, na primeira página", () => {
    expect(lerEstadoDaRonda({})).toEqual(RONDA_SEM_FILTRO);
    expect(RONDA_SEM_FILTRO).toEqual({
      mostrar: "falta",
      pavimento: null,
      pagina: 0,
      inspecao: null,
      distribuir: false,
      ir: null,
    });
  });

  it("mostrar é uma das abas da ronda; o resto é o que falta", () => {
    for (const filtro of FILTROS_DA_RONDA) {
      expect(lerEstadoDaRonda({ mostrar: filtro }).mostrar).toBe(filtro);
    }
    // "tudo" existe na consulta, mas nunca foi do endereço.
    for (const torto of [...HOSTIS, "tudo", "FEITOS", "feito"]) {
      expect(lerEstadoDaRonda({ mostrar: torto }).mostrar).toBe("falta");
    }
  });

  it("pavimento é meus, todos ou um id", () => {
    expect(lerEstadoDaRonda({ pavimento: "meus" }).pavimento).toBe("meus");
    expect(lerEstadoDaRonda({ pavimento: "todos" }).pavimento).toBe("todos");
    expect(lerEstadoDaRonda({ pavimento: ID.toUpperCase() }).pavimento).toBe(
      ID,
    );
    for (const torto of [...HOSTIS, "Meus", "todas"]) {
      expect(lerEstadoDaRonda({ pavimento: torto }).pavimento).toBeNull();
    }
  });

  it("a página começa em 0 no endereço, como a ronda sempre escreveu", () => {
    expect(lerEstadoDaRonda({ pagina: "0" }).pagina).toBe(0);
    expect(lerEstadoDaRonda({ pagina: "1" }).pagina).toBe(1);
    expect(lerEstadoDaRonda({ pagina: "37" }).pagina).toBe(37);
    expect(lerEstadoDaRonda({ pagina: "007" }).pagina).toBe(7);
    expect(lerEstadoDaRonda({ pagina: "999999999" }).pagina).toBe(100_000);
    for (const torto of [
      ...HOSTIS,
      "-1",
      "1.5",
      "1e3",
      "0x10",
      "+2",
      " 2",
      "2 ",
      "Infinity",
      "NaN",
      "1234567890",
    ]) {
      expect(lerEstadoDaRonda({ pagina: torto }).pagina).toBe(0);
    }
  });

  it("das janelas fica uma: a inspeção vale mais que distribuir", () => {
    expect(lerEstadoDaRonda({ inspecao: ID.toUpperCase() }).inspecao).toBe(ID);
    expect(lerEstadoDaRonda({ distribuir: "1" }).distribuir).toBe(true);
    expect(lerEstadoDaRonda({ inspecao: ID, distribuir: "1" })).toMatchObject({
      inspecao: ID,
      distribuir: false,
    });
    for (const torto of [...HOSTIS, "0", "true", ID]) {
      expect(lerEstadoDaRonda({ distribuir: torto }).distribuir).toBe(false);
    }
    for (const torto of HOSTIS) {
      expect(lerEstadoDaRonda({ inspecao: torto }).inspecao).toBeNull();
      // Inspeção torta não é janela aberta: distribuir vale.
      expect(
        lerEstadoDaRonda({ inspecao: torto, distribuir: "1" }).distribuir,
      ).toBe(true);
    }
  });

  it("ir só aceita proximo", () => {
    expect(lerEstadoDaRonda({ ir: "proximo" }).ir).toBe("proximo");
    for (const torto of [...HOSTIS, "anterior", "Proximo"]) {
      expect(lerEstadoDaRonda({ ir: torto }).ir).toBeNull();
    }
  });
});

describe("enderecoDaRonda", () => {
  it("sem filtro, é o endereço da ronda", () => {
    expect(enderecoDaRonda(ID)).toBe(`/rondas/${ID}`);
    expect(enderecoDaRonda(ID.toUpperCase(), RONDA_SEM_FILTRO)).toBe(
      `/rondas/${ID}`,
    );
  });

  it("id torto não vira pedaço de endereço: volta a lista", () => {
    for (const torto of HOSTIS) {
      expect(enderecoDaRonda(torto, { mostrar: "feitos" })).toBe("/rondas");
    }
  });

  it("escreve com os nomes e a base de sempre", () => {
    expect(
      enderecoDaRonda(ID, { mostrar: "feitos", pavimento: "todos", pagina: 2 }),
    ).toBe(`/rondas/${ID}?mostrar=feitos&pavimento=todos&pagina=2`);
    expect(enderecoDaRonda(ID, { pavimento: OUTRO, inspecao: ID })).toBe(
      `/rondas/${ID}?pavimento=${OUTRO}&inspecao=${ID}`,
    );
    expect(enderecoDaRonda(ID, { distribuir: true })).toBe(
      `/rondas/${ID}?distribuir=1`,
    );
    expect(enderecoDaRonda(ID, { inspecao: OUTRO, distribuir: true })).toBe(
      `/rondas/${ID}?inspecao=${OUTRO}`,
    );
    expect(enderecoDaRonda(ID, { ir: "proximo" })).toBe(
      `/rondas/${ID}?ir=proximo`,
    );
    // O que a tela de hoje escreve é lido igual.
    expect(
      lerEstadoDaRonda({
        mostrar: "sem_acesso",
        pavimento: "meus",
        pagina: "3",
      }),
    ).toMatchObject({ mostrar: "sem_acesso", pavimento: "meus", pagina: 3 });
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    for (const estado of [
      RONDA_SEM_FILTRO,
      { ...RONDA_SEM_FILTRO, mostrar: "com_problema" as const, pagina: 4 },
      { ...RONDA_SEM_FILTRO, pavimento: "meus", inspecao: OUTRO },
      { ...RONDA_SEM_FILTRO, pavimento: OUTRO, distribuir: true },
      {
        ...RONDA_SEM_FILTRO,
        mostrar: "manutencao" as const,
        ir: "proximo" as const,
      },
    ]) {
      expect(lerEstadoDaRonda(busca(enderecoDaRonda(ID, estado)))).toEqual(
        estado,
      );
    }
  });
});

describe("enderecoNovoDeRondas, a tradução dos endereços antigos", () => {
  it("as páginas que viram aba ou janela da lista", () => {
    expect(enderecoNovoDeRondas({ de: "programacao" })).toBe(
      "/rondas?aba=programacao",
    );
    expect(enderecoNovoDeRondas({ de: "checklists" })).toBe(
      "/rondas?aba=checklists",
    );
    expect(enderecoNovoDeRondas({ de: "planejar" })).toBe(
      "/rondas?aba=programacao&planejar=1",
    );
    expect(enderecoNovoDeRondas({ de: "mudar", id: ID.toUpperCase() })).toBe(
      `/rondas?aba=programacao&mudar=${ID}`,
    );
    // Esses endereços não tinham filtro: o que vier na busca não é copiado.
    expect(
      enderecoNovoDeRondas(
        { de: "programacao" },
        { mes: "2026-03", unidade: ID, x: "<script>", aba: "checklists" },
      ),
    ).toBe("/rondas?aba=programacao");
  });

  it("as páginas que viram janela da ronda guardam filtro, pavimento e página", () => {
    expect(enderecoNovoDeRondas({ de: "distribuir", rondaId: ID })).toBe(
      `/rondas/${ID}?distribuir=1`,
    );
    expect(
      enderecoNovoDeRondas({ de: "inspecao", rondaId: ID, inspecaoId: OUTRO }),
    ).toBe(`/rondas/${ID}?inspecao=${OUTRO}`);
    expect(
      enderecoNovoDeRondas(
        { de: "inspecao", rondaId: ID, inspecaoId: OUTRO },
        {
          mostrar: "feitos",
          pavimento: "todos",
          pagina: "2",
          // Nada disto passa: não é copiado cru, e a janela é a do desvio.
          distribuir: "1",
          ir: "proximo",
          inspecao: ID,
          x: "<script>",
        },
      ),
    ).toBe(
      `/rondas/${ID}?mostrar=feitos&pavimento=todos&pagina=2&inspecao=${OUTRO}`,
    );
  });

  it("id torto cai na lista ou na ronda sem janela", () => {
    for (const torto of HOSTIS) {
      expect(enderecoNovoDeRondas({ de: "mudar", id: torto })).toBe(
        "/rondas?aba=programacao",
      );
      expect(enderecoNovoDeRondas({ de: "distribuir", rondaId: torto })).toBe(
        "/rondas",
      );
      expect(
        enderecoNovoDeRondas({
          de: "inspecao",
          rondaId: torto,
          inspecaoId: ID,
        }),
      ).toBe("/rondas");
      expect(
        enderecoNovoDeRondas({
          de: "inspecao",
          rondaId: ID,
          inspecaoId: torto,
        }),
      ).toBe(`/rondas/${ID}`);
    }
  });

  it("todo endereço novo começa em /rondas e só tem chaves conhecidas", () => {
    const conhecidas = new Set([
      "aba",
      "mes",
      "unidade",
      "planejar",
      "mudar",
      "distribuir",
      "tipos",
      "mostrar",
      "pavimento",
      "pagina",
      "inspecao",
      "ir",
    ]);
    const hostil = Object.fromEntries(
      [...conhecidas, "x", "__proto__"].map((chave) => [chave, "<script>"]),
    );
    for (const endereco of [
      enderecoNovoDeRondas({ de: "programacao" }, hostil),
      enderecoNovoDeRondas({ de: "checklists" }, hostil),
      enderecoNovoDeRondas({ de: "planejar" }, hostil),
      enderecoNovoDeRondas({ de: "mudar", id: ID }, hostil),
      enderecoNovoDeRondas({ de: "distribuir", rondaId: ID }, hostil),
      enderecoNovoDeRondas(
        { de: "inspecao", rondaId: ID, inspecaoId: OUTRO },
        hostil,
      ),
      enderecoDeRondas(lerEstadoDeRondas(hostil)),
      enderecoDaRonda(ID, lerEstadoDaRonda(hostil)),
    ]) {
      expect(endereco.startsWith("/rondas")).toBe(true);
      expect(endereco).not.toContain("script");
      expect(endereco).not.toContain("//");
      for (const chave of Object.keys(busca(endereco))) {
        expect(conhecidas.has(chave)).toBe(true);
      }
    }
  });
});
