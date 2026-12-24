import { describe, expect, it } from "vitest";
import {
  completa,
  type ItemDaTela,
  primeiroPendente,
  type Rascunho,
  vencido,
} from "./rascunho";

const item = (id: string, critico = false): ItemDaTela => ({
  id,
  pergunta: "Está no lugar?",
  comoVerificar: "",
  problema: "Fora do lugar",
  critico,
  vale: [],
});

const rascunho = (mais: Partial<Rascunho>): Rascunho => ({
  inspecaoId: "i",
  comecouEm: "2026-12-24T12:00:00.000Z",
  checklistVersao: 1,
  itens: [item("a", true), item("b")],
  respostas: {},
  fotos: [],
  observacao: "",
  salvoEm: 0,
  ...mais,
});

describe("rascunho da inspeção", () => {
  it("para no primeiro item sem resposta", () => {
    expect(primeiroPendente(rascunho({}))).toBe(0);
    expect(
      primeiroPendente(
        rascunho({ respostas: { a: { resposta: "conforme" } } }),
      ),
    ).toBe(1);
  });

  it("não conforme só está completo com foto", () => {
    const sem = rascunho({ respostas: { b: { resposta: "nao_conforme" } } });
    expect(completa(sem, item("b"))).toBe(false);
    const com = { ...sem, fotos: [{ id: "f", itemId: "b", daGaleria: false }] };
    expect(completa(com, item("b"))).toBe(true);
  });

  it("crítico que não se aplica pede o porquê", () => {
    const r = rascunho({ respostas: { a: { resposta: "nao_se_aplica" } } });
    expect(completa(r, item("a", true))).toBe(false);
    r.respostas.a.porque = "Não há";
    expect(completa(r, item("a", true))).toBe(true);
  });

  it("vale por 7 dias", () => {
    const dia = 24 * 60 * 60 * 1000;
    expect(vencido({ salvoEm: 0 }, 7 * dia)).toBe(false);
    expect(vencido({ salvoEm: 0 }, 7 * dia + 1)).toBe(true);
  });
});
