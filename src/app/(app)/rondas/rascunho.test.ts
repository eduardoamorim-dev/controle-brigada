import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apagarRascunhosDe,
  apagarTodosOsRascunhos,
  chaveDoRascunho,
  completa,
  contarRascunhosDe,
  donosDosRascunhos,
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

/** Um `localStorage` de mentira, só com o que os rascunhos usam. */
function gavetaFalsa(chaves: string[]) {
  const dados = new Map(chaves.map((c) => [c, "{}"]));
  vi.stubGlobal("localStorage", {
    get length() {
      return dados.size;
    },
    key: (i: number) => [...dados.keys()][i] ?? null,
    getItem: (c: string) => dados.get(c) ?? null,
    setItem: (c: string, v: string) => void dados.set(c, v),
    removeItem: (c: string) => void dados.delete(c),
  });
  return dados;
}

describe("apagar rascunhos ao sair", () => {
  afterEach(() => vi.unstubAllGlobals());

  const de = (usuarioId: string, equipamentoId: string) =>
    chaveDoRascunho({ usuarioId, rondaId: "r1", equipamentoId });

  it("os de uma pessoa saem, os de outra ficam", () => {
    const dados = gavetaFalsa([
      de("ana", "e1"),
      de("ana", "e2"),
      de("bia", "e1"),
      "outra-coisa-do-site",
    ]);
    apagarRascunhosDe("ana");
    expect([...dados.keys()]).toEqual([de("bia", "e1"), "outra-coisa-do-site"]);
  });

  it("um id que é começo de outro não leva os do outro", () => {
    const dados = gavetaFalsa([de("ana", "e1"), de("ana2", "e1")]);
    apagarRascunhosDe("ana");
    expect([...dados.keys()]).toEqual([de("ana2", "e1")]);
  });

  it("diz de quem são os rascunhos do aparelho, e quantos são de cada um", () => {
    gavetaFalsa([
      de("ana", "e1"),
      de("ana", "e2"),
      de("bia", "e1"),
      "outra-coisa-do-site",
    ]);
    expect(donosDosRascunhos()).toEqual(["ana", "bia"]);
    expect(contarRascunhosDe("ana")).toBe(2);
    expect(contarRascunhosDe("an")).toBe(0);
  });

  it("ao sair da conta saem todos, e só os rascunhos", () => {
    const dados = gavetaFalsa([
      de("ana", "e1"),
      de("bia", "e1"),
      "outra-coisa-do-site",
    ]);
    apagarTodosOsRascunhos();
    expect([...dados.keys()]).toEqual(["outra-coisa-do-site"]);
  });
});
