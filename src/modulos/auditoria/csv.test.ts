import { describe, expect, it } from "vitest";
import { montarCsv } from "./csv";

describe("CSV da auditoria", () => {
  it.each([
    "=1+1",
    "+55",
    "-2",
    "@soma",
    "\tx",
    "\r=1",
    "\n=1",
    " =1",
    "\u00a0+1",
    "\uff1d1",
    " \uff201",
    "\u200b=1",
    "\u2060\u200b +1",
    "\ufeff-1",
    "\u00ad@x",
    "\u3164=1",
    "\u0001=1",
  ])("célula %j não vira fórmula", (valor) => {
    expect(montarCsv([[valor]])).toBe(`\uFEFF"'${valor}"\r\n`);
  });

  it("separa por ponto e vírgula e dobra as aspas", () => {
    expect(montarCsv([["a;b", 'diz "oi"']])).toBe(
      '\uFEFF"a;b";"diz ""oi"""\r\n',
    );
  });
});
