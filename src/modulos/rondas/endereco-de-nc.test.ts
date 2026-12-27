import { describe, expect, it } from "vitest";
import {
  BUSCA_MAXIMA_DE_NC,
  type EstadoDeNc,
  enderecoDeNc,
  enderecoDeNcSemCpf,
  enderecoNovoDoDetalheDeNc,
  lerEstadoDeNc,
  NC_SEM_FILTRO,
  PAGINA_MAXIMA_DE_NC,
} from "./endereco-de-nc";

const ID = "3f2c1a4e-5b6d-4c7e-8f90-a1b2c3d4e5f6";
const OUTRO = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
// Um CPF de formato válido, inventado para teste.
const CPF = "52998224725";

const parametros = (endereco: string) =>
  Object.fromEntries(new URL(endereco, "http://x").searchParams);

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
  "1e3",
  "-1",
  `${ID}x`,
  `${ID}/../${OUTRO}`,
  "ABERTA",
  "%00",
];

describe("o endereço de Não-conformidades", () => {
  it("sem nada é a lista sem filtro", () => {
    expect(lerEstadoDeNc({})).toEqual(NC_SEM_FILTRO);
    expect(enderecoDeNc()).toBe("/nao-conformidades");
    expect(enderecoDeNc(NC_SEM_FILTRO)).toBe("/nao-conformidades");
  });

  it("lê cada chave, com os nomes de sempre", () => {
    expect(
      lerEstadoDeNc({
        situacao: "em_atendimento",
        busca: "  mangueira  ",
        gravidade: "alta",
        tipo: "extintor",
        unidade: ID.toUpperCase(),
        edificacao: OUTRO,
        responsavel: ID,
        minhas: "1",
        vencidas: "1",
        sem_responsavel: "1",
        pagina: "3",
        item: OUTRO,
      }),
    ).toEqual({
      situacao: "em_atendimento",
      busca: "mangueira",
      gravidade: "alta",
      tipo: "extintor",
      unidadeId: ID,
      edificacaoId: OUTRO,
      responsavelId: ID,
      minhas: true,
      vencidas: true,
      semResponsavel: true,
      pagina: 3,
      item: OUTRO,
    });
  });

  it("os links que outras telas já escrevem continuam valendo", () => {
    expect(lerEstadoDeNc({ minhas: "1" })).toEqual({
      ...NC_SEM_FILTRO,
      minhas: true,
    });
    expect(lerEstadoDeNc({ vencidas: "1" }).vencidas).toBe(true);
    expect(lerEstadoDeNc({ sem_responsavel: "1" }).semResponsavel).toBe(true);
    expect(lerEstadoDeNc({ unidade: ID }).unidadeId).toBe(ID);
    // E o montador escreve do mesmo jeito.
    expect(enderecoDeNc({ minhas: true })).toBe("/nao-conformidades?minhas=1");
    expect(enderecoDeNc({ vencidas: true })).toBe(
      "/nao-conformidades?vencidas=1",
    );
    expect(enderecoDeNc({ semResponsavel: true })).toBe(
      "/nao-conformidades?sem_responsavel=1",
    );
    expect(enderecoDeNc({ unidadeId: ID })).toBe(
      `/nao-conformidades?unidade=${ID}`,
    );
  });

  it("ignora o que vem torto, em qualquer chave", () => {
    for (const torto of HOSTIS) {
      const lido = lerEstadoDeNc({
        situacao: torto,
        gravidade: torto,
        tipo: torto,
        unidade: torto,
        edificacao: torto,
        responsavel: torto,
        minhas: torto,
        vencidas: torto,
        sem_responsavel: torto,
        pagina: torto,
        item: torto,
      });
      expect(lido, torto).toEqual(NC_SEM_FILTRO);
    }
    // Só "1" liga um atalho.
    for (const quase of ["true", "sim", "01", "2", "on"]) {
      expect(lerEstadoDeNc({ minhas: quase }).minhas).toBe(false);
    }
    // Chave repetida: vale a primeira.
    expect(lerEstadoDeNc({ situacao: ["concluida", "aberta"] }).situacao).toBe(
      "concluida",
    );
  });

  it("a página começa em 0 no endereço e fica na faixa da consulta", () => {
    const pagina = (escrita: string) =>
      lerEstadoDeNc({ pagina: escrita }).pagina;
    expect(pagina("0")).toBe(0);
    expect(pagina("1")).toBe(1);
    expect(pagina("400")).toBe(PAGINA_MAXIMA_DE_NC);
    expect(pagina("401")).toBe(PAGINA_MAXIMA_DE_NC);
    expect(pagina("999999999")).toBe(PAGINA_MAXIMA_DE_NC);
    expect(pagina("1e3")).toBe(0);
    expect(pagina("0x10")).toBe(0);
    expect(pagina("2.5")).toBe(0);
    expect(enderecoDeNc({ pagina: 2 })).toBe("/nao-conformidades?pagina=2");
    for (const torta of [-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(enderecoDeNc({ pagina: torta })).toBe("/nao-conformidades");
    }
    expect(enderecoDeNc({ pagina: 9999 })).toBe(
      `/nao-conformidades?pagina=${PAGINA_MAXIMA_DE_NC}`,
    );
  });

  it("a busca é limpa como na consulta e escapada no endereço", () => {
    expect(lerEstadoDeNc({ busca: "a\u0000b\tc\n" }).busca).toBe("abc");
    expect(lerEstadoDeNc({ busca: "x".repeat(200) }).busca).toHaveLength(
      BUSCA_MAXIMA_DE_NC,
    );
    const estranha = "lacre & selo #7 ?x=1 <b> é";
    const endereco = enderecoDeNc({ busca: estranha });
    expect(endereco).toBe(
      `/nao-conformidades?busca=${new URLSearchParams({ b: estranha }).toString().slice(2)}`,
    );
    expect(endereco).not.toMatch(/[<> #]/);
    expect(lerEstadoDeNc(parametros(endereco)).busca).toBe(estranha);
    // Número e código continuam buscáveis.
    for (const comum of ["42", "EXT-001", "123456789", "extintor vencido"]) {
      expect(lerEstadoDeNc({ busca: comum }).busca).toBe(comum);
    }
  });

  it("busca que parece CPF não é lida nem escrita", () => {
    const formas = [
      CPF,
      "529.982.247-25",
      "529 982 247 25",
      "529..982..247--25",
      "529/982/247/25",
      `cpf ${CPF}`,
      `EXT-001 ${CPF}`,
      `0${CPF}9`,
    ];
    for (const forma of formas) {
      expect(lerEstadoDeNc({ busca: forma }).busca, forma).toBe("");
      expect(enderecoDeNc({ busca: forma }), forma).toBe("/nao-conformidades");
      expect(enderecoDeNc({ busca: forma, minhas: true }), forma).not.toContain(
        "529",
      );
    }
  });

  it("dá o endereço limpo para o desvio de quem chega com CPF", () => {
    expect(
      enderecoDeNcSemCpf({
        busca: "529.982.247-25",
        situacao: "aberta",
        minhas: "1",
        pagina: "2",
        volta: "//exemplo.test",
      }),
    ).toBe("/nao-conformidades?situacao=aberta&minhas=1&pagina=2");
    expect(enderecoDeNcSemCpf({ busca: CPF })).toBe("/nao-conformidades");
    // Sem CPF não há desvio.
    expect(enderecoDeNcSemCpf({})).toBeNull();
    expect(enderecoDeNcSemCpf({ busca: "" })).toBeNull();
    expect(enderecoDeNcSemCpf({ busca: "mangueira" })).toBeNull();
    expect(enderecoDeNcSemCpf({ busca: "123456789", minhas: "1" })).toBeNull();
  });

  it("CPF em busca repetida ou depois do corte também desvia", () => {
    // Chave repetida: o leitor usa a primeira, mas a segunda está na barra.
    expect(enderecoDeNcSemCpf({ busca: ["mangueira", CPF] })).toBe(
      "/nao-conformidades?busca=mangueira",
    );
    expect(
      enderecoDeNcSemCpf({ busca: ["mangueira", "selo", "529.982.247-25"] }),
    ).toBe("/nao-conformidades?busca=mangueira");
    expect(enderecoDeNcSemCpf({ busca: ["", CPF], minhas: "1" })).toBe(
      "/nao-conformidades?minhas=1",
    );
    expect(enderecoDeNcSemCpf({ busca: [CPF, "mangueira"] })).toBe(
      "/nao-conformidades",
    );
    // Repetida sem CPF: nada a desviar.
    expect(enderecoDeNcSemCpf({ busca: ["mangueira", "selo"] })).toBeNull();

    // Depois do corte de 80: o CPF não chega à consulta, mas está na barra.
    const longa = `${"x".repeat(BUSCA_MAXIMA_DE_NC)} ${CPF}`;
    expect(enderecoDeNcSemCpf({ busca: longa })).toBe("/nao-conformidades");
    expect(lerEstadoDeNc({ busca: longa }).busca).toBe("");
    expect(enderecoDeNc({ busca: longa })).toBe("/nao-conformidades");
    // Atravessando o corte, e em algarismos de largura cheia (NFKC).
    const noCorte = `${"x".repeat(BUSCA_MAXIMA_DE_NC - 5)}${CPF}`;
    expect(enderecoDeNcSemCpf({ busca: noCorte })).toBe("/nao-conformidades");
    expect(lerEstadoDeNc({ busca: noCorte }).busca).toBe("");
    const largos = [...CPF]
      .map((d) => String.fromCodePoint(0xff10 + Number(d)))
      .join("");
    expect(enderecoDeNcSemCpf({ busca: largos })).toBe("/nao-conformidades");
    expect(enderecoDeNcSemCpf({ busca: ["a", largos] })).toBe(
      "/nao-conformidades?busca=a",
    );
    // Longa sem CPF: fica, cortada.
    expect(enderecoDeNcSemCpf({ busca: "y".repeat(300) })).toBeNull();
    expect(lerEstadoDeNc({ busca: "y".repeat(300) }).busca).toHaveLength(
      BUSCA_MAXIMA_DE_NC,
    );
  });

  it("escreve só o que foge do padrão, sempre na mesma ordem", () => {
    expect(
      enderecoDeNc({
        item: OUTRO,
        pagina: 1,
        semResponsavel: true,
        vencidas: true,
        minhas: true,
        responsavelId: ID,
        edificacaoId: OUTRO,
        unidadeId: ID,
        tipo: "extintor",
        gravidade: "media",
        busca: "selo",
        situacao: "concluida",
      }),
    ).toBe(
      `/nao-conformidades?situacao=concluida&busca=selo&gravidade=media&tipo=extintor&unidade=${ID}&edificacao=${OUTRO}&responsavel=${ID}&minhas=1&vencidas=1&sem_responsavel=1&pagina=1&item=${OUTRO}`,
    );
  });

  it("o montador fecha o estado que não veio do leitor", () => {
    const solto = {
      situacao: "inventada",
      busca: 7,
      gravidade: "gravíssima",
      tipo: "foguete",
      unidadeId: "../..",
      edificacaoId: "x",
      responsavelId: "__proto__",
      minhas: "sim",
      vencidas: 1,
      semResponsavel: "1",
      pagina: "7",
      item: "<script>",
    } as unknown as EstadoDeNc;
    expect(enderecoDeNc(solto)).toBe("/nao-conformidades");
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    const estados: Partial<EstadoDeNc>[] = [
      {},
      { situacao: "aberta" },
      { situacao: "concluida", pagina: 4 },
      { busca: "EXT-001", gravidade: "alta", tipo: "hidrante" },
      { unidadeId: ID, edificacaoId: OUTRO, responsavelId: ID },
      { minhas: true, vencidas: true, semResponsavel: true },
      { item: ID },
      { situacao: "em_atendimento", busca: "a b&c", item: OUTRO, pagina: 2 },
    ];
    for (const estado of estados) {
      const endereco = enderecoDeNc(estado);
      const lido = lerEstadoDeNc(parametros(endereco));
      expect(lido, endereco).toEqual({ ...NC_SEM_FILTRO, ...estado });
      expect(enderecoDeNc(lido)).toBe(endereco);
    }
  });

  it("o endereço antigo do detalhe abre a janela na lista", () => {
    expect(enderecoNovoDoDetalheDeNc(ID)).toBe(`/nao-conformidades?item=${ID}`);
    expect(enderecoNovoDoDetalheDeNc(ID.toUpperCase())).toBe(
      `/nao-conformidades?item=${ID}`,
    );
    expect(
      enderecoNovoDoDetalheDeNc(ID, { situacao: "concluida", item: OUTRO }),
    ).toBe(`/nao-conformidades?situacao=concluida&item=${ID}`);
    for (const torto of HOSTIS) {
      expect(enderecoNovoDoDetalheDeNc(torto), torto).toBe(
        "/nao-conformidades",
      );
    }
  });
});
