import { describe, expect, it } from "vitest";
import { fichaParaATela, listaParaATela } from "./para-a-tela";

// A lista e a janela rodam no navegador: o que estas funções devolvem é o que
// vai na resposta da página. Os testes olham o texto inteiro do que sai, como
// quem lê a resposta, e não só os campos que a tela mostra.

const RESPONSAVEL = "11111111-1111-4111-8111-111111111111";
const QUEM_ABRIU = "22222222-2222-4222-8222-222222222222";
const EMPRESA = "33333333-3333-4333-8333-333333333333";
const OUTRO = "44444444-4444-4444-8444-444444444444";

type Lista = Parameters<typeof listaParaATela>[0];
type Ficha = Parameters<typeof fichaParaATela>[0];

const lista = (responsaveis: { id: string; nome: string }[] = []) =>
  ({
    itens: [
      {
        id: "nc-1",
        numero: 1,
        titulo: "Acesso bloqueado",
        gravidade: "alta",
        situacao: "em_atendimento",
        prazo: "2027-01-08",
        concluidaEm: null,
        atrasada: false,
        equipamentoId: "eq-1",
        codigo: "EXT-001",
        tipo: "extintor",
        responsavelId: RESPONSAVEL,
        temResponsavel: true,
        responsavel: undefined,
        endereco: { edificacao: "Anexo", caminho: ["Térreo"] },
        // Um campo que a consulta ganhe amanhã não pode sair sozinho.
        campoNovoDaConsulta: QUEM_ABRIU,
      },
    ],
    temMais: false,
    numeros: { vencidas: 0, semResponsavel: 0, comigo: 0 },
    grupos: { aberta: 0, em_atendimento: 1, concluida: 0 },
    abas: { aberta: 0, em_atendimento: 1, concluida: 0 },
    veNomes: false,
    total: 1,
    opcoes: { unidades: [], edificacoes: [], responsaveis },
  }) as unknown as Lista;

const ficha = (muda: Record<string, unknown> = {}) =>
  ({
    id: "nc-1",
    organizacaoId: EMPRESA,
    numero: 1,
    equipamentoId: "eq-1",
    edificacaoId: "ed-1",
    itemId: "lacre",
    titulo: "Acesso bloqueado",
    gravidade: "alta",
    situacao: "em_atendimento",
    responsavelId: RESPONSAVEL,
    prazo: "2027-01-08",
    inspecaoId: null,
    rondaId: "ronda-1",
    observacao: null,
    conclusao: null,
    oQueFoiFeito: null,
    abertaPor: QUEM_ABRIU,
    criadoEm: new Date(0),
    concluidaEm: null,
    versao: 3,
    responsavel: undefined,
    equipamento: {
      id: "eq-1",
      codigo: "EXT-001",
      tipo: "extintor",
      retirado: false,
      endereco: undefined,
    },
    andamentos: [
      {
        id: "a-1",
        acao: "responsavel",
        // Os dados de cada troca guardam o id de quem ficou responsável.
        dados: { responsavelId: OUTRO, fotoIds: ["foto-1", 7, null] },
        texto: null,
        em: new Date(0),
        autor: undefined,
      },
    ],
    fotos: [{ id: "foto-2", daGaleria: false, em: new Date(0) }],
    podeTratar: false,
    podeContar: false,
    podeReabrir: false,
    responsaveis: [],
    ...muda,
  }) as unknown as Ficha;

describe("o que a lista de não-conformidades manda ao navegador", () => {
  it("não leva o id do responsável de linha nenhuma", () => {
    const saida = JSON.stringify(listaParaATela(lista()));
    expect(saida).not.toContain(RESPONSAVEL);
    expect(saida).not.toContain("responsavelId");
  });

  it("não deixa a linha casar com o nome das opções do filtro", () => {
    // Quem vê nomes só em outro prédio recebe a opção com o id e o nome; a
    // linha deste prédio não pode trazer o id que liga os dois.
    const saida = listaParaATela(
      lista([{ id: RESPONSAVEL, nome: "Pessoa da Sede" }]),
    );
    expect(saida.opcoes.responsaveis).toHaveLength(1);
    expect(JSON.stringify(saida.itens)).not.toContain(RESPONSAVEL);
  });

  it("leva só os campos escritos, e nenhum campo novo da consulta", () => {
    const saida = listaParaATela(lista());
    expect(Object.keys(saida.itens[0]).sort()).toEqual(
      [
        "atrasada",
        "codigo",
        "endereco",
        "gravidade",
        "id",
        "numero",
        "prazo",
        "responsavel",
        "situacao",
        "temResponsavel",
        "tipo",
        "titulo",
      ].sort(),
    );
    expect(Object.keys(saida).sort()).toEqual(
      [
        "abas",
        "itens",
        "numeros",
        "opcoes",
        "temMais",
        "total",
        "veNomes",
      ].sort(),
    );
    expect(JSON.stringify(saida)).not.toContain(QUEM_ABRIU);
  });

  it("continua dizendo que há responsável", () => {
    expect(listaParaATela(lista()).itens[0].temResponsavel).toBe(true);
  });
});

describe("o que a janela da não-conformidade manda ao navegador", () => {
  it("para quem não trata, não leva id de responsável, de quem abriu nem da empresa", () => {
    const saida = fichaParaATela(ficha());
    const texto = JSON.stringify(saida);
    expect(texto).not.toContain(RESPONSAVEL);
    expect(texto).not.toContain(QUEM_ABRIU);
    expect(texto).not.toContain(EMPRESA);
    // O id guardado nos dados de um andamento também fica.
    expect(texto).not.toContain(OUTRO);
    expect(saida.temResponsavel).toBe(true);
    expect(saida.responsavelMarcado).toBeNull();
  });

  it("para quem trata sem ver nomes (lista de pessoas vazia), o id também não vai", () => {
    const saida = fichaParaATela(ficha({ podeTratar: true, responsaveis: [] }));
    expect(saida.responsavelMarcado).toBeNull();
    expect(JSON.stringify(saida)).not.toContain(RESPONSAVEL);
  });

  it("para quem trata e o vê na lista de pessoas, o id vai, para o diálogo vir marcado", () => {
    const saida = fichaParaATela(
      ficha({
        podeTratar: true,
        responsaveis: [{ id: RESPONSAVEL, nome: "Pessoa" }],
      }),
    );
    expect(saida.responsavelMarcado).toBe(RESPONSAVEL);
  });

  it("dos dados do andamento leva só os ids de foto que são texto", () => {
    const saida = fichaParaATela(ficha());
    expect(saida.andamentos[0]).toEqual({
      id: "a-1",
      acao: "responsavel",
      texto: null,
      em: new Date(0),
      autor: undefined,
      fotoIds: ["foto-1"],
    });
    expect(saida.fotoIds).toEqual(["foto-2"]);
  });

  it("diz se veio de ronda sem levar o id da ronda", () => {
    expect(fichaParaATela(ficha()).deRonda).toBe(true);
    expect(fichaParaATela(ficha({ rondaId: null })).deRonda).toBe(false);
    expect(JSON.stringify(fichaParaATela(ficha()))).not.toContain("ronda-1");
  });

  it("sem responsável, diz que não há", () => {
    const saida = fichaParaATela(ficha({ responsavelId: null }));
    expect(saida.temResponsavel).toBe(false);
    expect(saida.responsavelMarcado).toBeNull();
  });
});
