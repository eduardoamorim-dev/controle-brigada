import { describe, expect, it } from "vitest";
import type { Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  assinou,
  cuidaDasAtas,
  faltaAssinar,
  jaAconteceu,
  letrasVisiveis,
  linha,
  paragrafos,
  temControleNoTexto,
  vejoAAta,
} from "./regras";

const empresa: Lugar = { unidadeId: null, edificacaoId: null };
const u1: Lugar = { unidadeId: "u1", edificacaoId: null };
const u2: Lugar = { unidadeId: "u2", edificacaoId: null };
const p1: Lugar = { unidadeId: "u1", edificacaoId: "p1" };
const p2: Lugar = { unidadeId: "u1", edificacaoId: "p2" };

const ator = (permissao: Permissao | null, lugar = empresa): Ator => ({
  usuarioId: "u",
  organizacaoId: "o",
  membroId: "m",
  concessoes: permissao ? [{ permissao, ...lugar }] : [],
});

const ninguem = { participo: false, respondo: false };

describe("quem cuida", () => {
  it("brigada.atas no lugar da ata ou num lugar maior", () => {
    const onde = (lugar: Lugar) =>
      [empresa, u1, u2, p1, p2].filter((l) =>
        cuidaDasAtas(ator("brigada.atas", lugar), l),
      );
    expect(onde(empresa)).toHaveLength(5);
    expect(onde(u1)).toEqual([u1, p1, p2]);
    expect(onde(p1)).toEqual([p1]);
    expect(cuidaDasAtas(ator("brigada.ver"), empresa)).toBe(false);
    expect(cuidaDasAtas(ator("brigada.mural"), empresa)).toBe(false);
  });
});

describe("quem vê", () => {
  const ata = (situacao: "rascunho" | "publicada" | "cancelada", l = p1) => ({
    ...l,
    situacao,
  });

  it("rascunho, só quem cuida, nem o participante", () => {
    const todos = { participo: true, respondo: true };
    expect(vejoAAta(ator("brigada.atas"), ata("rascunho"), ninguem)).toBe(true);
    expect(vejoAAta(ator("brigada.ver"), ata("rascunho"), todos)).toBe(false);
    expect(vejoAAta(ator(null), ata("rascunho"), todos)).toBe(false);
    // Cuidar de outro prédio não mostra o rascunho deste.
    expect(vejoAAta(ator("brigada.atas", p2), ata("rascunho"), todos)).toBe(
      false,
    );
  });

  it("publicada e cancelada: quem participa, quem responde e quem vê o lugar", () => {
    for (const situacao of ["publicada", "cancelada"] as const) {
      const a = ata(situacao);
      expect(vejoAAta(ator(null), a, ninguem)).toBe(false);
      expect(vejoAAta(ator(null), a, { ...ninguem, participo: true })).toBe(
        true,
      );
      expect(vejoAAta(ator(null), a, { ...ninguem, respondo: true })).toBe(
        true,
      );
      expect(vejoAAta(ator("brigada.ver", u1), a, ninguem)).toBe(true);
      expect(vejoAAta(ator("brigada.ver", p2), a, ninguem)).toBe(false);
      expect(vejoAAta(ator("brigada.ver", u2), a, ninguem)).toBe(false);
      // Ver o prédio não mostra a ata da unidade inteira.
      expect(
        vejoAAta(ator("brigada.ver", p1), ata(situacao, u1), ninguem),
      ).toBe(false);
      expect(vejoAAta(ator("equipamentos.ver"), a, ninguem)).toBe(false);
    }
  });
});

describe("assinatura", () => {
  it("vale para a versão que a pessoa assinou", () => {
    expect(assinou(null, 1)).toBeNull();
    expect(assinou(undefined, 1)).toBeNull();
    expect(assinou(1, 1)).toBe("atual");
    expect(assinou(1, 2)).toBe("anterior");
    expect(assinou(2, 2)).toBe("atual");
  });

  it("falta a de quem participa de ata publicada, e de novo depois da retificação", () => {
    const publicada = { situacao: "publicada" as const, versaoDoTexto: 2 };
    expect(faltaAssinar(publicada, true, null)).toBe(true);
    expect(faltaAssinar(publicada, true, 1)).toBe(true);
    expect(faltaAssinar(publicada, true, 2)).toBe(false);
    expect(faltaAssinar(publicada, false, null)).toBe(false);
    for (const situacao of ["rascunho", "cancelada"] as const) {
      expect(faltaAssinar({ situacao, versaoDoTexto: 1 }, true, null)).toBe(
        false,
      );
    }
  });

  it("a ata se publica a partir do dia da reunião", () => {
    expect(jaAconteceu("2026-12-24", "2026-12-24")).toBe(true);
    expect(jaAconteceu("2026-12-23", "2026-12-24")).toBe(true);
    expect(jaAconteceu("2026-12-25", "2026-12-24")).toBe(false);
  });
});

describe("texto simples", () => {
  it("o título vira uma linha, sem os de direção", () => {
    expect(linha("  Reunião\u202e   de \n dezembro ")).toBe(
      "Reunião de dezembro",
    );
    expect(linha(12)).toBe("");
  });

  it("o texto guarda as quebras de linha, de um jeito só", () => {
    expect(paragrafos(" a\r\nb\rc\u2066 ")).toBe("a\nb\nc");
    expect(paragrafos(null)).toBe("");
  });

  it("o que não se vê não conta como letra", () => {
    expect(letrasVisiveis(" \u200b\u2060\n")).toBe(0);
    expect(letrasVisiveis("a\u200b")).toBe(1);
  });

  it("controle só a quebra de linha e a tabulação", () => {
    expect(temControleNoTexto("a\n\tb")).toBe(false);
    expect(temControleNoTexto("a\u0007b")).toBe(true);
    expect(temControleNoTexto("a\u0000")).toBe(true);
  });
});
