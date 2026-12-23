import { describe, expect, it } from "vitest";
import { passouDoPrazo } from "./prazo-da-sessao";

const agora = new Date("2026-12-22T12:00:00Z");
const ha = (horas: number) => new Date(agora.getTime() - horas * 3_600_000);
const DIA = 24;

describe("prazo máximo da sessão", () => {
  it("usuário comum: 7 dias", () => {
    expect(passouDoPrazo(ha(6 * DIA), false, agora)).toBe(false);
    expect(passouDoPrazo(ha(7 * DIA), false, agora)).toBe(true);
  });

  it("super admin: 12 horas", () => {
    expect(passouDoPrazo(ha(11), true, agora)).toBe(false);
    expect(passouDoPrazo(ha(12), true, agora)).toBe(true);
  });

  it("os prazos são configuráveis", () => {
    const prazos = { comumS: 3600, superAdminS: 60 };
    expect(passouDoPrazo(ha(2), false, agora, prazos)).toBe(true);
  });
});
