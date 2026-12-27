import { describe, expect, it } from "vitest";
import {
  CHAVES_DA_LISTA,
  enderecoDaLista,
  LISTA_SEM_FILTRO,
  lerEstadoDaLista,
} from "@/modulos/equipamentos/endereco-da-lista";
import type { TipoDeDocumento } from "@/modulos/regularizacao/regras";
import {
  ABAS_DA_FICHA,
  ABAS_DE_PREDIOS,
  CHAVES_DA_FICHA,
  type EstadoDaFicha,
  type EstadoDePredios,
  enderecoDaFicha,
  enderecoDePredios,
  enderecoNovoDePredios,
  estadoDaAbaEquipamentos,
  FICHA_SEM_FILTRO,
  lerEstadoDaFicha,
  lerEstadoDePredios,
  PREDIOS_SEM_FILTRO,
} from "./endereco";

const ID = "3f2c1a4e-5b6d-4c7e-8f90-a1b2c3d4e5f6";
const OUTRO = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const TERCEIRO = "11111111-2222-4333-8444-555555555555";

/** Os parâmetros de busca de um endereço, como a página os recebe. */
const parametros = (endereco: string) =>
  Object.fromEntries(new URL(endereco, "http://x").searchParams);
const chaves = (endereco: string) => [
  ...new URL(endereco, "http://x").searchParams.keys(),
];

// O que um navegador mal-intencionado pode mandar em qualquer chave.
const HOSTIS = [
  "",
  " ",
  "../..",
  "//exemplo.test",
  "https://exemplo.test",
  "<script>alert(1)</script>",
  "' or 1=1 --",
  "__proto__",
  "constructor",
  "null",
  "undefined",
  "1e3",
  "-1",
  `${ID}x`,
  `${ID}/../${OUTRO}`,
  "DOCUMENTOS",
  "%00",
];

describe("a lista /predios", () => {
  it("sem nada é a aba Prédios, sem filtro e sem janela", () => {
    expect(lerEstadoDePredios({})).toEqual(PREDIOS_SEM_FILTRO);
    expect(enderecoDePredios()).toBe("/predios");
    expect(enderecoDePredios(PREDIOS_SEM_FILTRO)).toBe("/predios");
  });

  it("lê cada chave", () => {
    expect(lerEstadoDePredios({ arquivados: "1" }).arquivados).toBe(true);
    expect(
      lerEstadoDePredios({
        aba: "documentos",
        predio: ID.toUpperCase(),
        tipo: "avcb",
        situacao: "vencido",
        pagina: "3",
        documento: OUTRO,
      }),
    ).toEqual({
      ...PREDIOS_SEM_FILTRO,
      aba: "documentos",
      edificacaoId: ID,
      tipo: "avcb",
      situacao: "vencido",
      pagina: 2,
      documento: OUTRO,
    });
    expect(
      lerEstadoDePredios({
        aba: "processos",
        predio: ID,
        situacao: "todos",
        pagina: "2",
        processo: OUTRO,
      }),
    ).toEqual({
      ...PREDIOS_SEM_FILTRO,
      aba: "processos",
      edificacaoId: ID,
      situacao: "todos",
      pagina: 1,
      processo: OUTRO,
    });
    expect(
      lerEstadoDePredios({ adicionar: "edificacao", unidade: ID }),
    ).toEqual({
      ...PREDIOS_SEM_FILTRO,
      adicionar: "edificacao",
      unidadeId: ID,
    });
    expect(lerEstadoDePredios({ adicionar: "unidade" }).adicionar).toBe(
      "unidade",
    );
  });

  it("cada filtro só vale na aba dele", () => {
    // Na aba Prédios não há filtro de documento nem página.
    expect(
      lerEstadoDePredios({
        predio: ID,
        tipo: "avcb",
        situacao: "vencido",
        pagina: "4",
      }),
    ).toEqual(PREDIOS_SEM_FILTRO);
    // Fora da aba Prédios não há arquivados nem a janela de adicionar.
    for (const aba of ["documentos", "processos"]) {
      const lido = lerEstadoDePredios({
        aba,
        arquivados: "1",
        adicionar: "edificacao",
        unidade: ID,
      });
      expect(lido.arquivados).toBe(false);
      expect(lido.adicionar).toBeNull();
      expect(lido.unidadeId).toBeNull();
    }
    // Processos não têm tipo, e de situação só "todos".
    const processos = lerEstadoDePredios({
      aba: "processos",
      tipo: "avcb",
      situacao: "vencido",
    });
    expect(processos.tipo).toBeNull();
    expect(processos.situacao).toBeNull();
    // A unidade só acompanha a edificação nova.
    expect(
      lerEstadoDePredios({ adicionar: "unidade", unidade: ID }).unidadeId,
    ).toBeNull();
    expect(lerEstadoDePredios({ unidade: ID }).unidadeId).toBeNull();
  });

  it("só uma janela: documento, depois processo, depois adicionar", () => {
    const tudo = lerEstadoDePredios({
      documento: ID,
      processo: OUTRO,
      adicionar: "unidade",
    });
    expect([tudo.documento, tudo.processo, tudo.adicionar]).toEqual([
      ID,
      null,
      null,
    ]);
    const semDocumento = lerEstadoDePredios({
      processo: OUTRO,
      adicionar: "unidade",
    });
    expect([semDocumento.processo, semDocumento.adicionar]).toEqual([
      OUTRO,
      null,
    ]);
    expect(
      enderecoDePredios({
        documento: ID,
        processo: OUTRO,
        adicionar: "edificacao",
        unidadeId: TERCEIRO,
      }),
    ).toBe(`/predios?documento=${ID}`);
  });

  it("ignora o que vem torto, em qualquer chave", () => {
    for (const torto of HOSTIS) {
      expect(
        lerEstadoDePredios({
          aba: torto,
          arquivados: torto,
          predio: torto,
          tipo: torto,
          situacao: torto,
          pagina: torto,
          adicionar: torto,
          unidade: torto,
          documento: torto,
          processo: torto,
        }),
        torto,
      ).toEqual(PREDIOS_SEM_FILTRO);
      // Com a aba certa, o resto torto continua fora.
      expect(
        lerEstadoDePredios({
          aba: "documentos",
          predio: torto,
          tipo: torto,
          situacao: torto,
          pagina: torto,
          documento: torto,
          processo: torto,
        }),
        torto,
      ).toEqual({ ...PREDIOS_SEM_FILTRO, aba: "documentos" });
    }
    // Chave repetida: vale a primeira.
    expect(lerEstadoDePredios({ aba: ["processos", "documentos"] }).aba).toBe(
      "processos",
    );
    // Só "1" liga.
    for (const quase of ["true", "sim", "01", "2"]) {
      expect(lerEstadoDePredios({ arquivados: quase }).arquivados).toBe(false);
    }
  });

  it("a página fica na faixa da consulta", () => {
    const pagina = (escrita: string) =>
      lerEstadoDePredios({ aba: "documentos", pagina: escrita }).pagina;
    expect(pagina("1")).toBe(0);
    expect(pagina("2")).toBe(1);
    expect(pagina("0")).toBe(0);
    expect(pagina("999999999")).toBe(100_000);
    expect(pagina("1e3")).toBe(0);
    expect(pagina("0x10")).toBe(0);
    expect(pagina("2.5")).toBe(0);
    expect(enderecoDePredios({ aba: "documentos", pagina: 2 })).toBe(
      "/predios?aba=documentos&pagina=3",
    );
    for (const torta of [-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(enderecoDePredios({ aba: "documentos", pagina: torta })).toBe(
        "/predios?aba=documentos",
      );
    }
  });

  it("escreve só o que foge do padrão, sempre na mesma ordem", () => {
    expect(
      enderecoDePredios({
        processo: null,
        documento: OUTRO,
        pagina: 1,
        situacao: "todos",
        tipo: "clcb",
        edificacaoId: ID,
        aba: "documentos",
      }),
    ).toBe(
      `/predios?aba=documentos&predio=${ID}&tipo=clcb&situacao=todos&pagina=2&documento=${OUTRO}`,
    );
    expect(enderecoDePredios({ arquivados: true })).toBe(
      "/predios?arquivados=1",
    );
    expect(enderecoDePredios({ adicionar: "edificacao", unidadeId: ID })).toBe(
      `/predios?adicionar=edificacao&unidade=${ID}`,
    );
  });

  it("o montador fecha o estado que não veio do leitor", () => {
    const solto = {
      aba: "inventada",
      arquivados: "sim",
      edificacaoId: "../..",
      tipo: "foguete",
      situacao: "<script>",
      pagina: "7",
      adicionar: "tudo",
      unidadeId: "x",
      documento: "y",
      processo: "__proto__",
    } as unknown as EstadoDePredios;
    expect(enderecoDePredios(solto)).toBe("/predios");
    expect(
      enderecoDePredios({
        aba: "documentos",
        tipo: "foguete" as TipoDeDocumento,
      }),
    ).toBe("/predios?aba=documentos");
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    const estados: Partial<EstadoDePredios>[] = [
      {},
      { arquivados: true },
      { adicionar: "unidade" },
      { adicionar: "edificacao", unidadeId: ID },
      { arquivados: true, adicionar: "edificacao" },
      { documento: ID },
      { processo: ID },
      ...ABAS_DE_PREDIOS.flatMap((aba) => [
        { aba },
        { aba, edificacaoId: ID, situacao: "todos" as const, pagina: 3 },
        { aba, tipo: "avcb" as const, situacao: "breve" as const },
        { aba, documento: OUTRO, pagina: 1 },
        { aba, processo: OUTRO, edificacaoId: ID },
      ]),
    ];
    for (const estado of estados) {
      const endereco = enderecoDePredios(estado);
      const lido = lerEstadoDePredios(parametros(endereco));
      // Montar de novo o que se leu dá o mesmo endereço.
      expect(enderecoDePredios(lido), endereco).toBe(endereco);
      expect(lerEstadoDePredios(parametros(enderecoDePredios(lido)))).toEqual(
        lido,
      );
    }
  });
});

describe("a ficha /predios/<id>", () => {
  it("sem nada é a Visão geral", () => {
    expect(lerEstadoDaFicha({})).toEqual(FICHA_SEM_FILTRO);
    expect(enderecoDaFicha(ID)).toBe(`/predios/${ID}`);
    expect(enderecoDaFicha(ID.toUpperCase())).toBe(`/predios/${ID}`);
  });

  it("nenhuma chave da ficha é chave da lista de Equipamentos", () => {
    for (const chave of CHAVES_DA_FICHA) {
      expect(CHAVES_DA_LISTA as readonly string[]).not.toContain(chave);
    }
    // A lista de chaves de Equipamentos é a que o montador de lá escreve.
    const cheio = enderecoDaLista({
      tipo: "extintor",
      unidadeId: ID,
      edificacaoId: OUTRO,
      localId: TERCEIRO,
      situacao: "em_uso",
      busca: "portaria",
      aba: "vencido",
      ordem: { por: "codigo", sentido: "desc" },
      pagina: 2,
      item: ID,
    });
    expect(chaves(cheio).sort()).toEqual([...CHAVES_DA_LISTA].sort());
    // E as da ficha são as que o montador daqui escreve.
    const escritas = new Set<string>();
    for (const aba of ABAS_DA_FICHA) {
      for (const estado of [
        { tipo: "avcb", situacao: "todos", pagina: 2, documento: ID },
        { processo: ID },
        { andares: true },
      ] as Partial<EstadoDaFicha>[]) {
        for (const c of chaves(enderecoDaFicha(ID, { aba, ...estado }))) {
          escritas.add(c);
        }
      }
    }
    expect([...escritas].sort()).toEqual([...CHAVES_DA_FICHA].sort());
  });

  it("os dois leitores convivem no mesmo endereço, na aba Equipamentos", () => {
    const base = enderecoDaFicha(ID, { aba: "equipamentos" });
    expect(base).toBe(`/predios/${ID}?ver=equipamentos`);
    const daLista = {
      ...LISTA_SEM_FILTRO,
      tipo: "extintor" as const,
      aba: "vencido" as const,
      busca: "portaria",
      pagina: 2,
      item: OUTRO,
    };
    const endereco = enderecoDaLista(daLista, base);
    expect(endereco).toBe(
      `/predios/${ID}?ver=equipamentos&tipo=extintor&busca=portaria&aba=vencido&pagina=3&item=${OUTRO}`,
    );
    // Um "?" só.
    expect(endereco.split("?")).toHaveLength(2);
    const p = parametros(endereco);
    // Cada leitor lê o seu e ignora o do outro.
    expect(lerEstadoDaFicha(p)).toEqual({
      ...FICHA_SEM_FILTRO,
      aba: "equipamentos",
    });
    expect(lerEstadoDaLista(p)).toEqual(daLista);
    // Sem filtro nenhum, a base volta inteira.
    expect(enderecoDaLista({}, base)).toBe(base);
    // E a lista sozinha continua como era.
    expect(enderecoDaLista({ tipo: "extintor" })).toBe(
      "/equipamentos?tipo=extintor",
    );
  });

  it("lê cada chave, com os nomes próprios da ficha", () => {
    expect(
      lerEstadoDaFicha({
        ver: "documentos",
        "tipo-doc": "avcb",
        estado: "vencido",
        pag: "3",
        documento: ID.toUpperCase(),
      }),
    ).toEqual({
      ...FICHA_SEM_FILTRO,
      aba: "documentos",
      tipo: "avcb",
      situacao: "vencido",
      pagina: 2,
      documento: ID,
    });
    expect(lerEstadoDaFicha({ ver: "locais", andares: "1" })).toEqual({
      ...FICHA_SEM_FILTRO,
      aba: "locais",
      andares: true,
    });
    // As chaves de Equipamentos não dizem nada à ficha.
    expect(
      lerEstadoDaFicha({
        aba: "documentos",
        tipo: "avcb",
        situacao: "vencido",
        pagina: "3",
        item: ID,
      }),
    ).toEqual(FICHA_SEM_FILTRO);
  });

  it("cada filtro só vale na aba dele, e só uma janela", () => {
    for (const aba of ABAS_DA_FICHA) {
      const lido = lerEstadoDaFicha({
        ver: aba,
        "tipo-doc": "avcb",
        estado: "vencido",
        pag: "4",
        andares: "1",
      });
      expect(lido.tipo, aba).toBe(aba === "documentos" ? "avcb" : null);
      expect(lido.situacao, aba).toBe(aba === "documentos" ? "vencido" : null);
      expect(lido.pagina, aba).toBe(
        aba === "documentos" || aba === "processos" ? 3 : 0,
      );
      expect(lido.andares, aba).toBe(aba === "locais");
    }
    expect(
      lerEstadoDaFicha({ ver: "processos", estado: "todos" }).situacao,
    ).toBe("todos");
    // Documento, depois processo, depois andares.
    const tudo = lerEstadoDaFicha({
      ver: "locais",
      documento: ID,
      processo: OUTRO,
      andares: "1",
    });
    expect([tudo.documento, tudo.processo, tudo.andares]).toEqual([
      ID,
      null,
      false,
    ]);
    const semDocumento = lerEstadoDaFicha({
      ver: "locais",
      processo: OUTRO,
      andares: "1",
    });
    expect([semDocumento.processo, semDocumento.andares]).toEqual([
      OUTRO,
      false,
    ]);
    // Na aba Equipamentos a janela é a do equipamento: a ficha não abre a dela.
    const comEquipamentos = lerEstadoDaFicha({
      ver: "equipamentos",
      documento: ID,
      processo: OUTRO,
      andares: "1",
    });
    expect(comEquipamentos).toEqual({
      ...FICHA_SEM_FILTRO,
      aba: "equipamentos",
    });
  });

  it("ignora o que vem torto, e id torto de prédio volta à lista", () => {
    for (const torto of HOSTIS) {
      expect(
        lerEstadoDaFicha({
          ver: torto,
          "tipo-doc": torto,
          estado: torto,
          pag: torto,
          documento: torto,
          processo: torto,
          andares: torto,
        }),
        torto,
      ).toEqual(FICHA_SEM_FILTRO);
      expect(enderecoDaFicha(torto, { aba: "locais" }), torto).toBe("/predios");
    }
    const solto = {
      aba: "inventada",
      tipo: "foguete",
      situacao: "<script>",
      pagina: "7",
      documento: "y",
      processo: "__proto__",
      andares: "sim",
    } as unknown as EstadoDaFicha;
    expect(enderecoDaFicha(ID, solto)).toBe(`/predios/${ID}`);
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    for (const aba of ABAS_DA_FICHA) {
      for (const estado of [
        {},
        { tipo: "avcb", situacao: "breve", pagina: 2 },
        { situacao: "todos", pagina: 1, documento: OUTRO },
        { processo: OUTRO },
        { andares: true },
      ] as Partial<EstadoDaFicha>[]) {
        const endereco = enderecoDaFicha(ID, { aba, ...estado });
        expect(endereco.startsWith(`/predios/${ID}`)).toBe(true);
        const lido = lerEstadoDaFicha(parametros(endereco));
        expect(lido.aba).toBe(aba);
        expect(enderecoDaFicha(ID, lido), endereco).toBe(endereco);
      }
    }
  });
});

describe("os endereços antigos", () => {
  it("cada um vai para o seu lugar novo", () => {
    expect(enderecoNovoDePredios({ de: "estrutura" })).toBe("/predios");
    expect(
      enderecoNovoDePredios({ de: "estrutura" }, { arquivados: "1" }),
    ).toBe("/predios?arquivados=1");
    expect(enderecoNovoDePredios({ de: "nova" })).toBe(
      "/predios?adicionar=edificacao",
    );
    expect(enderecoNovoDePredios({ de: "nova" }, { unidade: ID })).toBe(
      `/predios?adicionar=edificacao&unidade=${ID}`,
    );
    expect(enderecoNovoDePredios({ de: "edificacao", id: ID })).toBe(
      `/predios/${ID}?ver=locais`,
    );
    expect(enderecoNovoDePredios({ de: "andares", id: ID })).toBe(
      `/predios/${ID}?ver=locais&andares=1`,
    );
    expect(enderecoNovoDePredios({ de: "regularizacao" })).toBe(
      "/predios?aba=documentos",
    );
    expect(
      enderecoNovoDePredios(
        { de: "regularizacao" },
        { edificacaoId: ID, tipo: "avcb", situacao: "todos" },
      ),
    ).toBe(`/predios?aba=documentos&predio=${ID}&tipo=avcb&situacao=todos`);
  });

  it("a unidade do endereço antigo da regularização é descartada", () => {
    expect(
      enderecoNovoDePredios(
        { de: "regularizacao" },
        { unidadeId: ID, unidade: ID },
      ),
    ).toBe("/predios?aba=documentos");
  });

  it("nada torto passa para o endereço novo", () => {
    for (const torto of HOSTIS) {
      expect(enderecoNovoDePredios({ de: "edificacao", id: torto })).toBe(
        "/predios",
      );
      expect(enderecoNovoDePredios({ de: "andares", id: torto })).toBe(
        "/predios",
      );
      expect(
        enderecoNovoDePredios({ de: "estrutura" }, { arquivados: torto }),
      ).toBe("/predios");
      expect(enderecoNovoDePredios({ de: "nova" }, { unidade: torto })).toBe(
        "/predios?adicionar=edificacao",
      );
      expect(
        enderecoNovoDePredios(
          { de: "regularizacao" },
          { edificacaoId: torto, tipo: torto, situacao: torto },
        ),
      ).toBe("/predios?aba=documentos");
    }
    // Chaves que o endereço antigo não tinha não são levadas.
    const levado = enderecoNovoDePredios(
      { de: "estrutura" },
      { arquivados: "1", documento: ID, adicionar: "unidade", volta: "//x" },
    );
    expect(levado).toBe("/predios?arquivados=1");
  });
});

describe("a aba Equipamentos da ficha", () => {
  const predio = "3f2c1a4e-5b6d-4c7e-8f90-a1b2c3d4e5f6";
  const alheio = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

  it("trava o prédio da ficha, venha o que vier no endereço", () => {
    const estado = estadoDaAbaEquipamentos(predio.toUpperCase(), {
      ver: "equipamentos",
      predio: alheio,
      unidade: alheio,
      tipo: "extintor",
      busca: "EXT",
    });
    expect(estado).toMatchObject({
      edificacaoId: predio,
      unidadeId: null,
      tipo: "extintor",
      busca: "EXT",
    });
  });

  it("com id torto não há estado, para a lista não vir inteira", () => {
    for (const torto of ["", "torto", "../..", `${predio}x`]) {
      expect(estadoDaAbaEquipamentos(torto, {}), torto).toBeNull();
    }
  });
});
