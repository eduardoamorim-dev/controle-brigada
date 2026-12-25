import { describe, expect, it } from "vitest";
import { somarDias } from "@/modulos/equipamentos/regras";
import {
  CHAVES_DOS_TIPOS,
  DIAS_DE_AVISO,
  lerCampos,
  MAXIMOS,
  nomeDoDocumento,
  situacaoDoDocumento,
} from "./regras";

const hoje = "2026-12-24";
const doc = (venceEm: string | null, mais = {}) => ({
  tipo: "avcb" as const,
  venceEm,
  substituido: false,
  arquivado: false,
  ...mais,
});

describe("situação do documento", () => {
  it("vence no dia: hoje ainda vale; ontem, venceu", () => {
    expect(situacaoDoDocumento(doc("2026-12-23"), hoje)).toBe("vencido");
    expect(situacaoDoDocumento(doc("2026-12-24"), hoje)).toBe("breve");
  });

  it("o aviso vai até o último dia do prazo do tipo, inclusive", () => {
    const ultimo = somarDias(hoje, DIAS_DE_AVISO.avcb);
    expect(situacaoDoDocumento(doc(ultimo), hoje)).toBe("breve");
    expect(situacaoDoDocumento(doc(somarDias(ultimo, 1)), hoje)).toBe("em_dia");
    // Cada tipo com o seu número.
    const laudo = { ...doc(ultimo), tipo: "laudo" as const };
    expect(situacaoDoDocumento(laudo, hoje)).toBe(
      DIAS_DE_AVISO.laudo >= DIAS_DE_AVISO.avcb ? "breve" : "em_dia",
    );
  });

  it("sem vencimento não é 'em dia'", () => {
    expect(situacaoDoDocumento(doc(null), hoje)).toBe("sem_vencimento");
  });

  it("arquivado e substituído vêm antes do vencimento", () => {
    expect(
      situacaoDoDocumento(doc("2020-01-01", { substituido: true }), hoje),
    ).toBe("substituido");
    expect(
      situacaoDoDocumento(
        doc("2020-01-01", { substituido: true, arquivado: true }),
        hoje,
      ),
    ).toBe("arquivado");
  });

  it("todo tipo tem prazo de aviso", () => {
    for (const t of CHAVES_DOS_TIPOS)
      expect(DIAS_DE_AVISO[t]).toBeGreaterThan(0);
  });
});

describe("campos do documento", () => {
  const ok = { numero: " 12/2026 ", orgao: "CBMGO", observacao: "" };

  it("apara, e vazio vira nulo", () => {
    expect(lerCampos(ok, hoje)).toEqual({
      numero: "12/2026",
      orgao: "CBMGO",
      emitidoEm: null,
      venceEm: null,
      observacao: null,
    });
  });

  it("recusa texto maior que o teto, dizendo o campo", () => {
    for (const campo of ["numero", "orgao", "observacao"] as const) {
      const cabe = "a".repeat(MAXIMOS[campo]);
      expect(lerCampos({ ...ok, [campo]: cabe }, hoje)).not.toHaveProperty(
        "mensagem",
      );
      expect(lerCampos({ ...ok, [campo]: `${cabe}a` }, hoje)).toMatchObject({
        campo,
      });
    }
  });

  it("recusa caractere invisível e de controle; a observação aceita linhas", () => {
    expect(lerCampos({ numero: "12\u202e34" }, hoje)).toMatchObject({
      campo: "numero",
    });
    expect(lerCampos({ orgao: "CB\u200bM" }, hoje)).toMatchObject({
      campo: "orgao",
    });
    expect(lerCampos({ numero: "12\n34" }, hoje)).toMatchObject({
      campo: "numero",
    });
    expect(lerCampos({ observacao: "uma\nduas\r\ntrês" }, hoje)).toMatchObject({
      observacao: "uma\nduas\r\ntrês",
    });
    expect(lerCampos({ observacao: "uma\u0007" }, hoje)).toMatchObject({
      campo: "observacao",
    });
  });

  it("datas: inválida, emissão no futuro e vencimento antes da emissão", () => {
    expect(lerCampos({ emitidoEm: "2026-02-30" }, hoje)).toMatchObject({
      campo: "emitidoEm",
    });
    expect(lerCampos({ emitidoEm: "2026-12-25" }, hoje)).toMatchObject({
      campo: "emitidoEm",
    });
    expect(lerCampos({ emitidoEm: hoje }, hoje)).toMatchObject({
      emitidoEm: hoje,
    });
    expect(
      lerCampos({ emitidoEm: "2026-01-10", venceEm: "2026-01-10" }, hoje),
    ).toMatchObject({ campo: "venceEm" });
    // Já vencido se registra: é o que mais interessa saber.
    expect(
      lerCampos({ emitidoEm: "2020-01-10", venceEm: "2021-01-10" }, hoje),
    ).toMatchObject({ venceEm: "2021-01-10" });
  });

  it("o que não é texto vira vazio", () => {
    expect(lerCampos({ numero: 12, orgao: { a: 1 } }, hoje)).toMatchObject({
      numero: null,
      orgao: null,
    });
  });
});

it("nome do documento", () => {
  expect(nomeDoDocumento({ tipo: "avcb", numero: "12/2026" })).toBe(
    "AVCB nº 12/2026",
  );
  expect(nomeDoDocumento({ tipo: "laudo", numero: null })).toBe("Laudo");
});
