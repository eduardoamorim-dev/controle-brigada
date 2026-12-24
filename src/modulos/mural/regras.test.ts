import { describe, expect, it } from "vitest";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  cuidaDoMural,
  estaNoMuralDe,
  situacaoDoAviso,
  veQuemLeu,
} from "./regras";

const empresa = { unidadeId: null, edificacaoId: null };
const u1 = { unidadeId: "u1", edificacaoId: null };
const u2 = { unidadeId: "u2", edificacaoId: null };
const p1 = { unidadeId: "u1", edificacaoId: "p1" };
const p2 = { unidadeId: "u1", edificacaoId: "p2" };

describe("quem vê o aviso", () => {
  it("o cargo vale no lugar do aviso, dentro dele ou num lugar maior", () => {
    const vistos = (cargo: typeof p1 | typeof u1 | typeof empresa) =>
      [empresa, u1, u2, p1, p2].filter((l) => estaNoMuralDe([cargo], l));
    expect(vistos(empresa)).toEqual([empresa, u1, u2, p1, p2]);
    expect(vistos(u1)).toEqual([empresa, u1, p1, p2]);
    expect(vistos(p1)).toEqual([empresa, u1, p1]);
  });

  it("sem cargo, nada", () => {
    expect(estaNoMuralDe([], empresa)).toBe(false);
  });
});

describe("quem cuida e quem vê os nomes", () => {
  const ator = (permissao: "brigada.mural" | "brigada.ver"): Ator => ({
    usuarioId: "u",
    organizacaoId: "o",
    membroId: "m",
    concessoes: [{ permissao, ...u1 }],
  });

  it("a permissão precisa cobrir o lugar inteiro do aviso", () => {
    const publica = ator("brigada.mural");
    expect(
      [empresa, u1, u2, p1].map((l) => cuidaDoMural(publica, l as never)),
    ).toEqual([false, true, false, true]);
    expect(veQuemLeu(publica, u1)).toBe(false);
    expect(veQuemLeu(ator("brigada.ver"), p1)).toBe(true);
  });
});

describe("situação", () => {
  const de = (valeDe: string, valeAte: string | null, arquivado = false) =>
    situacaoDoAviso({ valeDe, valeAte, arquivado }, "2026-12-24");

  it("o primeiro e o último dia entram", () => {
    expect(de("2026-12-24", "2026-12-24")).toBe("vigente");
    expect(de("2026-01-01", null)).toBe("vigente");
    expect(de("2026-12-25", null)).toBe("programado");
    expect(de("2026-12-01", "2026-12-23")).toBe("vencido");
    expect(de("2026-12-01", null, true)).toBe("arquivado");
  });
});
