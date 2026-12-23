import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const abrir = (caminho: string) =>
  proxy(new NextRequest(`http://localhost:3000${caminho}`));

describe("proxy", () => {
  it("o convite abre sem sessão", () => {
    expect(abrir("/convite").headers.get("location")).toBeNull();
  });

  it("área logada manda quem não tem sessão para a entrada", () => {
    expect(abrir("/pessoas").headers.get("location")).toContain("/entrar");
  });
});
