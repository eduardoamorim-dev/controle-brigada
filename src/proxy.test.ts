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

describe("o que é igual para todos: service worker e página da ronda sem sinal", () => {
  // Como o navegador abre uma página: conta logada, aparelho conhecido.
  const logada = (caminho: string) =>
    proxy(
      new NextRequest(`http://localhost:3000${caminho}`, {
        headers: {
          accept: "text/html",
          cookie: "brigada.session_token=x.y; brigada.aparelho=abc",
        },
      }),
    );

  it.each([
    "/sw.js",
    "/rondas/sem-sinal",
  ])("%s abre sem sessão, sem desvio e sem cookie", (caminho) => {
    const resposta = abrir(caminho);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("location")).toBeNull();
    expect(resposta.headers.get("set-cookie")).toBeNull();
  });

  it.each([
    "/sw.js",
    "/rondas/sem-sinal",
  ])("%s com sessão e aparelho conhecido responde igual: sem cookie", (caminho) => {
    // O controle: a mesma conta, em /rondas, recebe o cookie do aparelho.
    expect(logada("/rondas").headers.get("set-cookie")).toContain(
      "brigada.aparelho=abc",
    );
    const resposta = logada(caminho);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("location")).toBeNull();
    expect(resposta.headers.get("set-cookie")).toBeNull();
  });

  it.each([
    "/sw.jsx",
    "/sw.js/x",
    "/sw.js/",
    "/SW.js",
    "/rondas/sw.js",
    "/sw.js.map",
    "/rondas",
    "/rondas/sem-sinal/x",
    "/rondas/sem-sinal/",
    "/rondas/sem-sinalx",
    "/rondas/Sem-Sinal",
    "/rondas/sem-sinal.html",
  ])("só o endereço exato: %s continua indo para a entrada", (caminho) => {
    expect(abrir(caminho).headers.get("location")).toBe(
      "http://localhost:3000/entrar",
    );
  });

  it("os vizinhos, com sessão, continuam como área logada: recebem o cookie do aparelho", () => {
    for (const caminho of ["/rondas/sem-sinal/x", "/rondas/sem-sinalx"]) {
      expect(logada(caminho).headers.get("set-cookie"), caminho).toContain(
        "brigada.aparelho=abc",
      );
    }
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
