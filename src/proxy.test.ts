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

describe("etiqueta lida sem conta aberta", () => {
  const volta = (caminho: string) =>
    abrir(caminho).cookies.get("brigada.volta");

  it("vai entrar e guarda só o código", () => {
    const resposta = abrir("/q/mR3xT0kQ8vLzP2wY");
    expect(new URL(resposta.headers.get("location") ?? "").pathname).toBe(
      "/entrar",
    );
    expect(resposta.headers.get("cache-control")).toContain("no-store");
    expect(volta("/q/mR3xT0kQ8vLzP2wY")).toMatchObject({
      value: "mR3xT0kQ8vLzP2wY",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 900,
    });
  });

  it.each([
    "/q/curto",
    `/q/${"a".repeat(400)}`,
    "/q/abcdefgh/ijklmnop",
    "/q/https://mau.test",
    "/q//mau.test/aaaaaa",
    "/q/abcdefghijklm%2Fn",
    "/q/abcdefghijklmnop/",
  ])("código torto não vira cookie, e a resposta é a mesma: %s", (caminho) => {
    const resposta = abrir(caminho);
    expect(resposta.headers.get("location")).toBe(
      "http://localhost:3000/entrar?aviso=etiqueta",
    );
    expect(volta(caminho)).toBeUndefined();
  });
});
