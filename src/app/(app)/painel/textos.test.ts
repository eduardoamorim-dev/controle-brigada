import { describe, expect, it } from "vitest";
import type { ComecePorAqui } from "@/modulos/painel/comece";
import { cartaoDoComeco, comUnidade } from "./textos";

const um = { total: 1, unico: { id: "a", codigo: "EXT-1", titulo: "Furo" } };
const dois = { total: 2, unico: null };
// A não-conformidade abre em janela, pelo montador do módulo, que só aceita
// id de verdade.
const NC = "0190a0a0-0000-7000-8000-00000000000a";
const umaNc = { total: 1, unico: { id: NC, codigo: "EXT-1", titulo: "Furo" } };
const ronda = {
  rondaId: "r",
  tipo: "extintor" as const,
  unidade: "Matriz",
  edificacoes: ["Prédio"],
  pavimentos: ["1º andar", "2º andar"],
  faltam: 12,
  fazerAte: "2026-12-31",
  comecou: false,
};
const fichas = new Map([["a", "/equipamentos/extintores/a"]]);
const cartao = (c: ComecePorAqui) => cartaoDoComeco(c, { fichas });

describe("o cartão Comece por aqui", () => {
  const casos: [ComecePorAqui, string, string, string][] = [
    [
      {
        situacao: "ronda_fechando",
        rondaId: "r",
        tipo: "extintor",
        faltam: 4,
        dias: 1,
        possoInspecionar: false,
      },
      "A ronda de extintores fecha amanhã",
      "Ver ronda",
      "/rondas/r",
    ],
    [
      { situacao: "grave_sem_responsavel", ...dois },
      "2 não-conformidades de gravidade alta sem responsável",
      "Definir responsáveis",
      "/nao-conformidades?gravidade=alta&sem_responsavel=1",
    ],
    [
      { situacao: "minhas_fora_do_prazo", ...umaNc },
      "1 não-conformidade sua está fora do prazo",
      "Abrir não-conformidade",
      `/nao-conformidades?item=${NC}`,
    ],
    [
      { situacao: "justificativas", total: 3, rondaId: null },
      "3 justificativas esperam você",
      "Responder",
      "/painel?aba=vencimentos&assunto=respostas",
    ],
    [
      { situacao: "vencidos", ...um },
      "1 equipamento com prazo vencido",
      "Ver vencidos",
      "/equipamentos/extintores/a",
    ],
    [
      { situacao: "outras_fora_do_prazo", ...dois },
      "2 não-conformidades fora do prazo",
      "Ver atrasadas",
      "/nao-conformidades?vencidas=1",
    ],
    [
      { situacao: "meus_pavimentos", faltam: 12, rondas: [ronda] },
      "Faltam 12 extintores nos seus pavimentos",
      "Começar ronda de extintores",
      "/rondas/r",
    ],
    [
      { situacao: "minhas_no_prazo", ...dois, ate: "2026-12-26" },
      "2 não-conformidades para você resolver",
      "Ver as minhas",
      "/nao-conformidades?minhas=1",
    ],
    [
      {
        situacao: "pavimentos_livres",
        rondaId: "r",
        tipo: "alarme",
        pavimento: "3º andar",
        faltam: 4,
      },
      "Há pavimentos livres na ronda de alarme e detecção",
      "Ver pavimentos livres",
      "/rondas/r?pavimento=todos",
    ],
    [
      { situacao: "vencendo", ...dois, primeiro: null },
      "2 equipamentos vencem em até 30 dias",
      "Ver o que vence",
      "/painel?aba=vencimentos&assunto=prazos&quando=proximos",
    ],
    [
      { situacao: "sem_data", ...dois },
      "2 equipamentos sem data de prazo",
      "Informar datas",
      "/painel?aba=vencimentos&assunto=prazos&quando=sem_data",
    ],
  ];

  it.each(casos)("%o", (situacao, titulo, botao, href) => {
    expect(cartao(situacao)).toMatchObject({ titulo, botao, href });
  });

  it("leva a unidade do painel para a lista", () => {
    expect(comUnidade("/painel", "u")).toBe("/painel?unidade=u");
    expect(comUnidade("/painel?aba=vencimentos&assunto=prazos", "u")).toBe(
      "/painel?aba=vencimentos&assunto=prazos&unidade=u",
    );
  });
});

it("com duas rondas, o cartão fala só da que o botão abre", () => {
  const outra = { ...ronda, rondaId: "s", faltam: 3 };
  const c = cartao({
    situacao: "meus_pavimentos",
    faltam: 15,
    rondas: [ronda, outra],
  });
  expect(c.titulo).toBe("Faltam 12 extintores nos seus pavimentos");
  expect(c.href).toBe("/rondas/r");
});
