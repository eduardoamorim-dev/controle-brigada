import { describe, expect, it } from "vitest";
import {
  LISTA_SEM_FILTRO,
  lerEstadoDaLista,
} from "@/modulos/equipamentos/endereco-da-lista";
import {
  buscaParaOEndereco,
  buscaVemPorAcao,
  contarEquipamentos,
  enderecoSemCpfNaBusca,
  estadoDaTela,
  filtrosDoEstado,
  filtrosLigados,
  lerLugar,
  lugarDe,
  proximaOrdem,
  proximoPrazo,
} from "./estado-da-lista";

const ID = "018f3b1e-7c2a-7000-8000-000000000001";

describe("estado da lista de equipamentos", () => {
  it("a aba vira o filtro de grupo, e o resto vai como está no endereço", () => {
    const estado = lerEstadoDaLista({
      predio: ID,
      situacao: "manutencao",
      aba: "vencido",
      tipo: "extintor",
    });
    expect(filtrosDoEstado(estado)).toEqual({
      unidadeId: undefined,
      edificacaoId: ID,
      localId: undefined,
      situacao: "manutencao",
      grupo: "vencido",
    });
    // O tipo não é filtro da consulta: vai à parte.
    expect(filtrosDoEstado(estado)).not.toHaveProperty("tipo");
    // O filtro antigo de "algum prazo assim" não entra na lista nova.
    expect(filtrosDoEstado(estado)).not.toHaveProperty("prazo");
  });

  it("a busca do endereço vira filtro; vazia, não entra", () => {
    expect(
      filtrosDoEstado(lerEstadoDaLista({ busca: " EXT-001 " })).busca,
    ).toBe("EXT-001");
    expect(filtrosDoEstado(lerEstadoDaLista({})).busca).toBeUndefined();
    expect(
      filtrosDoEstado(lerEstadoDaLista({ busca: "   " })).busca,
    ).toBeUndefined();
  });

  it("busca confirmada vai ao endereço limpa; com CPF, não vai", () => {
    expect(buscaParaOEndereco("  EXT-001 ")).toBe("EXT-001");
    expect(buscaParaOEndereco("")).toBe("");
    // CPF de exemplo, válido pela conta: solto, pontuado e no meio do texto.
    expect(buscaParaOEndereco("52998224725")).toBe("");
    expect(buscaParaOEndereco("529.982.247-25")).toBe("");
    expect(buscaParaOEndereco("selo 52998224725")).toBe("");
    // Onze algarismos que não fecham a conta são um selo: vão.
    expect(buscaParaOEndereco("52998224700")).toBe("52998224700");
  });

  it("enquanto se digita, a lista vem por ação e nada vai ao endereço", () => {
    // Cada pedaço de um CPF digitado devagar: sempre por ação.
    const cpf = "52998224725";
    for (let n = 1; n <= cpf.length; n++) {
      expect(buscaVemPorAcao(cpf.slice(0, n), "")).toBe(true);
    }
    // Confirmada e lida pelo servidor: deixa de vir por ação.
    expect(buscaVemPorAcao("EXT-001", "EXT-001")).toBe(false);
    expect(buscaVemPorAcao(" EXT-001 ", "EXT-001")).toBe(false);
    // Mudou depois de confirmada: volta a vir por ação.
    expect(buscaVemPorAcao("EXT-0012", "EXT-001")).toBe(true);
    // Campo vazio não busca.
    expect(buscaVemPorAcao("", "EXT-001")).toBe(false);
    expect(buscaVemPorAcao("   ", "")).toBe(false);
  });

  it("sem_prazo não tem aba: o endereço que a pede abre Todos", () => {
    const estado = estadoDaTela(lerEstadoDaLista({ aba: "sem_prazo" }));
    expect(estado.aba).toBeNull();
    expect(filtrosDoEstado(estado).grupo).toBeUndefined();
    expect(estadoDaTela(lerEstadoDaLista({ aba: "breve" })).aba).toBe("breve");
  });

  it("ordenar: sobe, desce, volta ao padrão; outra coluna recomeça subindo", () => {
    const sobe = proximaOrdem(null, "codigo");
    expect(sobe).toEqual({ por: "codigo", sentido: "asc" });
    const desce = proximaOrdem(sobe, "codigo");
    expect(desce).toEqual({ por: "codigo", sentido: "desc" });
    expect(proximaOrdem(desce, "codigo")).toBeNull();
    expect(proximaOrdem(desce, "prazo")).toEqual({
      por: "prazo",
      sentido: "asc",
    });
  });

  it("o próximo prazo é o de data mais cedo, e sem data não conta", () => {
    const prazo = (tipo: string, venceEm: string | null) =>
      ({ tipo, venceEm, feitoEm: null, situacao: null, dias: null }) as never;
    expect(
      proximoPrazo([
        prazo("recarga", "2027-03-01"),
        prazo("teste_hidrostatico", null),
        prazo("inspecao_co2", "2026-12-31"),
      ]),
    ).toMatchObject({ tipo: "inspecao_co2", venceEm: "2026-12-31" });
    expect(proximoPrazo([prazo("recarga", null)])).toBeNull();
    expect(proximoPrazo([])).toBeNull();
  });

  it("o lugar é um valor só, e trocar de lugar solta o local", () => {
    expect(lugarDe(LISTA_SEM_FILTRO)).toBe("");
    expect(lugarDe({ unidadeId: ID, edificacaoId: null })).toBe(`u:${ID}`);
    // O prédio ganha: é o mais estreito.
    expect(lugarDe({ unidadeId: ID, edificacaoId: ID })).toBe(`p:${ID}`);
    expect(lerLugar(`p:${ID}`)).toEqual({
      unidadeId: null,
      edificacaoId: ID,
      localId: null,
    });
    expect(lerLugar("")).toEqual({
      unidadeId: null,
      edificacaoId: null,
      localId: null,
    });
  });

  it("conta os filtros ligados; aba, ordem e página não são filtro", () => {
    expect(filtrosLigados(LISTA_SEM_FILTRO)).toBe(0);
    expect(
      filtrosLigados({
        ...LISTA_SEM_FILTRO,
        aba: "vencido",
        ordem: { por: "codigo", sentido: "asc" },
        pagina: 3,
      }),
    ).toBe(0);
    expect(
      filtrosLigados({
        ...LISTA_SEM_FILTRO,
        tipo: "extintor",
        unidadeId: ID,
        edificacaoId: ID,
        localId: ID,
        situacao: "retirado",
      }),
    ).toBe(4);
  });

  it("link que chega com CPF na busca desvia para o mesmo endereço sem ela", () => {
    // Sem busca, ou com busca comum: a página segue.
    expect(enderecoSemCpfNaBusca({})).toBeNull();
    expect(
      enderecoSemCpfNaBusca({ busca: "EXT-001", tipo: "extintor" }),
    ).toBeNull();
    // Onze algarismos com dígito errado são número de selo.
    expect(enderecoSemCpfNaBusca({ busca: "52998224700" })).toBeNull();

    // CPF de exemplo, válido pela conta: o resto do endereço fica.
    const destino = enderecoSemCpfNaBusca({
      busca: "529.982.247-25",
      tipo: "extintor",
      aba: "vencido",
      pagina: "2",
      item: ID,
    });
    expect(destino).toBe(
      `/equipamentos?tipo=extintor&aba=vencido&pagina=2&item=${ID}`,
    );
    expect(enderecoSemCpfNaBusca({ busca: "selo 52998224725" })).toBe(
      "/equipamentos",
    );
    // Chave repetida: o CPF pode vir no segundo valor. O leitor fica com o
    // primeiro, e o destino só leva esse.
    expect(enderecoSemCpfNaBusca({ busca: ["EXT", "52998224725"] })).toBe(
      "/equipamentos?busca=EXT",
    );
    expect(enderecoSemCpfNaBusca({ busca: ["52998224725", "EXT"] })).toBe(
      "/equipamentos",
    );
    // Nenhum destino carrega os algarismos.
    for (const d of [
      destino,
      enderecoSemCpfNaBusca({ busca: "52998224725" }),
    ]) {
      expect(d?.replace(/\D/g, "")).not.toContain("52998224725");
    }
  });

  it("conta no singular e no plural", () => {
    expect(contarEquipamentos(1)).toBe("1 equipamento");
    expect(contarEquipamentos(0)).toBe("0 equipamentos");
    expect(contarEquipamentos(12)).toBe("12 equipamentos");
  });
});
