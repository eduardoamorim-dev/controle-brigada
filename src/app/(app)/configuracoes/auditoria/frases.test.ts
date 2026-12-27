import { describe, expect, it } from "vitest";
import { ACOES, type Campos } from "@/modulos/auditoria/catalogo";
import { ACOES_COM_FRASE, DESCONHECIDA, fraseDoRegistro } from "./frases";
import { linhasDoCsv } from "./textos";

const casos: [string, Campos, string][] = [
  [
    "empresa.criada",
    { alvo: "Metalúrgica", onde: "Matriz" },
    "Empresa Metalúrgica criada, com a unidade Matriz",
  ],
  [
    "local.criados",
    { quantidade: 12, onde: "Prédio A" },
    "12 locais criados em Prédio A",
  ],
  [
    "cargo.editado",
    { alvo: "Supervisor", mais: 2, menos: 1 },
    "Cargo Supervisor editado: 2 permissões a mais, 1 a menos",
  ],
  [
    "cargo.editado",
    { alvo: "Supervisor", menos: 1 },
    "Cargo Supervisor editado: 1 permissão a menos",
  ],
  [
    "edificacao.movida",
    { alvo: "A", de: "Matriz", para: "Filial", ganharam: 2 },
    "Edificação A passou da unidade Matriz para Filial. 2 pessoas ganharam o acesso a ela",
  ],
  [
    "ronda.distribuida",
    { tipo: "alarme", mes: "2026-12" },
    "Pavimentos da ronda de alarme e detecção de dezembro de 2026 distribuídos",
  ],
  [
    "equipamento.movido",
    { quantidade: 40, para: "Prédio A › 2º andar" },
    "40 equipamentos movidos para Prédio A › 2º andar",
  ],
  [
    "empresa.dados_editados",
    { de: "Acme", para: "Acme Brasil" },
    "A empresa Acme passou a se chamar Acme Brasil",
  ],
  // Registro antigo, de quando os valores não eram guardados.
  ["empresa.dados_editados", {}, "Dados da empresa editados"],
  [
    "equipamento.adicionado",
    { alvo: "EXT-014", onde: "Prédio A › 1º andar" },
    "EXT-014 cadastrado em Prédio A › 1º andar",
  ],
  [
    "ronda.fechada",
    { tipo: "extintor", mes: "2026-11", onde: "Matriz", semInspecao: 3 },
    "Ronda de extintores de novembro de 2026 fechada, Matriz. 3 equipamentos sem inspeção",
  ],
  [
    "inspecao.salva",
    { alvo: "EXT-014", problemas: 2, repetida: true },
    "EXT-014 inspecionado de novo: 2 itens não conformes",
  ],
  [
    "inspecao.salva",
    { alvo: "EXT-014", problemas: 0, semSinal: true },
    "EXT-014 inspecionado (sem sinal): conforme",
  ],
  [
    "inspecao.salva",
    { alvo: "EXT-014", problemas: 0, semSinal: true, horaNaoAceita: true },
    "EXT-014 inspecionado (sem sinal, hora do aparelho não aceita): conforme",
  ],
  [
    "inspecao.salva",
    { alvo: "EXT-014", problemas: 0, semSinal: true, semSessao: true },
    "EXT-014 inspecionado (sem sinal, preenchida sem conferir a conta): conforme",
  ],
  [
    "inspecao.salva",
    {
      alvo: "EXT-014",
      problemas: 1,
      semSinal: true,
      semSessao: true,
      horaNaoAceita: true,
    },
    "EXT-014 inspecionado (sem sinal, preenchida sem conferir a conta, hora do aparelho não aceita): 1 item não conforme",
  ],
  [
    // Sem a marca de fila a outra não aparece: pela tela ela não existe.
    "inspecao.salva",
    { alvo: "EXT-014", problemas: 0, semSessao: true },
    "EXT-014 inspecionado: conforme",
  ],
  [
    "nc.responsavel",
    { pessoa: "Carlos", numero: 12, data: "2026-12-26" },
    "Carlos ficou responsável pela não-conformidade nº 12, até 26/12/2026",
  ],
  [
    "documento.registrado",
    { alvo: "AVCB", onde: "Sede" },
    "Documento AVCB registrado em Sede",
  ],
  [
    "auditoria.exportada",
    { inicio: "2026-11-24", fim: "2026-12-24", registros: 1204 },
    "Auditoria exportada: de 24/11/2026 a 24/12/2026, 1.204 registros",
  ],
];

describe("frases da auditoria", () => {
  it.each(casos)("%s", (acao, campos, frase) => {
    expect(fraseDoRegistro(acao, campos)).toBe(frase);
  });

  it("toda ação tem frase mesmo sem campo nenhum, sem buraco no texto", () => {
    // Ação nova no servidor sem frase aqui sairia como "Alteração registrada".
    expect([...ACOES_COM_FRASE].sort()).toEqual(Object.keys(ACOES).sort());
    for (const acao of ACOES_COM_FRASE) {
      const frase = fraseDoRegistro(acao, {});
      expect(frase).not.toBe(DESCONHECIDA);
      expect(frase).not.toMatch(/undefined|null|NaN|\[object/);
      expect(frase[0]).toBe(frase[0].toLocaleUpperCase("pt-BR"));
    }
  });

  it("ação desconhecida não mostra conteúdo", () => {
    expect(fraseDoRegistro("x.nova", { alvo: "segredo" })).toBe(DESCONHECIDA);
    expect(fraseDoRegistro("toString", {})).toBe(DESCONHECIDA);
  });
});

it("cargo com nome e permissões mudados leva os dois no CSV", () => {
  const [, linha] = linhasDoCsv([
    {
      id: "1",
      quando: "2026-12-24T12:00:00Z",
      autor: { tipo: "sistema" },
      acao: "cargo.editado",
      area: "cargos",
      campos: { alvo: "Líder", mais: 1 },
      antes: "Supervisor",
      depois: "Líder",
      entraram: ["empresa.auditoria"],
      sairam: [],
    },
  ]);
  expect(linha.slice(5, 7)).toEqual([
    "Supervisor",
    "Líder; Entraram: Ver a auditoria",
  ]);
});
