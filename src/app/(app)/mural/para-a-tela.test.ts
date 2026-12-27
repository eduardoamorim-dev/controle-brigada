import { describe, expect, it } from "vitest";
import { COMECO_DO_TEXTO, cuidoParaATela, muralParaATela } from "./para-a-tela";

// As listas do Mural rodam no navegador: o que estas funções devolvem é o que
// vai na resposta da página. Os testes olham o texto inteiro do que sai, como
// quem lê a resposta, e não só os campos que a tela mostra.

const QUEM_PUBLICOU = "11111111-1111-4111-8111-111111111111";
const UNIDADE = "22222222-2222-4222-8222-222222222222";
const EDIFICACAO = "33333333-3333-4333-8333-333333333333";
const EMPRESA = "44444444-4444-4444-8444-444444444444";

type NoMural = Parameters<typeof muralParaATela>[0];
type QueCuido = Parameters<typeof cuidoParaATela>[0];

const FIM_DO_TEXTO = "o fim do texto, que só a janela mostra";

/** Uma linha como a consulta devolve, mais o que ela pode ganhar amanhã. */
const linha = {
  id: "aviso-1",
  titulo: "Simulado na sexta",
  texto: `Todos descem\n  pela   escada B. ${"x".repeat(400)} ${FIM_DO_TEXTO}`,
  prioridade: "importante",
  valeDe: "2026-12-24",
  valeAte: null,
  lugar: "Matriz",
  lidoEm: new Date("2026-12-25T12:00:00Z"),
  mudouDepoisDeLido: false,
  situacao: "no_mural",
  leituras: 3,
  leiturasAntesDaEdicao: 1,
  versao: 7,
  versaoDoTexto: 2,
  unidadeId: UNIDADE,
  edificacaoId: EDIFICACAO,
  publicadoPorId: QUEM_PUBLICOU,
  organizacaoId: EMPRESA,
};

const noMural = (itens = [linha]) =>
  ({
    itens,
    total: 51,
    temMais: true,
    podePublicar: true,
  }) as unknown as NoMural;

const queCuido = (itens = [linha]) =>
  ({ itens, total: 51, temMais: true }) as unknown as QueCuido;

describe("muralParaATela", () => {
  it("leva só os campos que a lista usa", () => {
    const saida = muralParaATela(noMural());
    expect(Object.keys(saida).sort()).toEqual([
      "aba",
      "itens",
      "temMais",
      "total",
    ]);
    expect(Object.keys(saida.itens[0]).sort()).toEqual([
      "comeco",
      "id",
      "lido",
      "lugar",
      "mudouDepoisDeLido",
      "prioridade",
      "titulo",
      "valeAte",
      "valeDe",
    ]);
    expect(saida.aba).toBe("mural");
    expect(saida.total).toBe(51);
    expect(saida.temMais).toBe(true);
  });

  it("não leva id de pessoa, de lugar nem de empresa", () => {
    const texto = JSON.stringify(muralParaATela(noMural()));
    for (const id of [QUEM_PUBLICOU, UNIDADE, EDIFICACAO, EMPRESA])
      expect(texto).not.toContain(id);
  });

  it("leva só o começo do texto, numa linha", () => {
    const [a] = muralParaATela(noMural()).itens;
    expect(a.comeco.startsWith("Todos descem pela escada B. xxx")).toBe(true);
    expect(a.comeco.endsWith("…")).toBe(true);
    expect(a.comeco.length).toBeLessThanOrEqual(COMECO_DO_TEXTO + 1);
    expect(JSON.stringify(a)).not.toContain(FIM_DO_TEXTO);
  });

  it("texto curto vai inteiro, sem reticências", () => {
    const [a] = muralParaATela(
      noMural([{ ...linha, texto: "  Curto.\n" }]),
    ).itens;
    expect(a.comeco).toBe("Curto.");
  });

  it("diz se foi lido, sem a hora da leitura", () => {
    const [lido, novo] = muralParaATela(
      noMural([linha, { ...linha, id: "aviso-2", lidoEm: null as never }]),
    ).itens;
    expect(lido.lido).toBe(true);
    expect(novo.lido).toBe(false);
    expect(JSON.stringify(lido)).not.toContain("2026-12-25T12");
  });
});

describe("cuidoParaATela", () => {
  it("leva só os campos que a lista usa", () => {
    const saida = cuidoParaATela(queCuido());
    expect(Object.keys(saida).sort()).toEqual([
      "aba",
      "itens",
      "temMais",
      "total",
    ]);
    expect(Object.keys(saida.itens[0]).sort()).toEqual([
      "id",
      "leituras",
      "leiturasAntesDaEdicao",
      "lugar",
      "prioridade",
      "situacao",
      "titulo",
      "valeAte",
      "valeDe",
    ]);
    expect(saida.aba).toBe("cuido");
  });

  it("não leva o texto do aviso nem id nenhum além do dele", () => {
    const texto = JSON.stringify(cuidoParaATela(queCuido()));
    expect(texto).not.toContain("escada B");
    for (const id of [QUEM_PUBLICOU, UNIDADE, EDIFICACAO, EMPRESA])
      expect(texto).not.toContain(id);
  });

  it("lista vazia sai vazia", () => {
    expect(cuidoParaATela(queCuido([])).itens).toEqual([]);
    expect(muralParaATela(noMural([])).itens).toEqual([]);
  });
});
