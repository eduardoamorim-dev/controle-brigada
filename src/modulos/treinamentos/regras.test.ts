import { describe, expect, it } from "vitest";
import { situacaoDoCertificado, venceEm } from "./regras";

describe("validade do certificado", () => {
  it("soma os meses; no fim do mês vale o último dia", () => {
    expect(venceEm({ data: "2026-03-10", validadeMeses: 12 })).toBe(
      "2027-03-10",
    );
    expect(venceEm({ data: "2028-02-29", validadeMeses: 12 })).toBe(
      "2029-02-28",
    );
    expect(venceEm({ data: "2026-01-31", validadeMeses: 1 })).toBe(
      "2026-02-28",
    );
    expect(venceEm({ data: "2026-03-10", validadeMeses: null })).toBeNull();
  });

  it("avisa 30 dias antes, e só vence no dia seguinte ao último", () => {
    const hoje = "2026-06-10";
    expect(situacaoDoCertificado("2026-06-09", hoje)).toBe("vencido");
    expect(situacaoDoCertificado("2026-06-10", hoje)).toBe("breve");
    expect(situacaoDoCertificado("2026-07-10", hoje)).toBe("breve");
    expect(situacaoDoCertificado("2026-07-11", hoje)).toBe("em_dia");
    expect(situacaoDoCertificado(null, hoje)).toBe("em_dia");
  });
});
