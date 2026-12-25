import { describe, expect, it, vi } from "vitest";
import configuracao from "../next.config";

// Os cabeçalhos saem de next.config.ts. Este teste lê a configuração, não a
// resposta de verdade: o que o servidor e a CDN entregam em produção se mede
// lá. Ele segura o que se quebra sem ninguém ver: a ordem das regras (quando
// duas põem o mesmo cabeçalho, vale a ÚLTIMA) e o endereço exato.

const regras = await configuracao.headers?.();

/** O que vale para um endereço, na ordem do Next: a última regra ganha. */
function cabecalhosDe(caminho: string): Record<string, string> {
  const valem: Record<string, string> = {};
  for (const regra of regras ?? []) {
    const serve = regra.source === "/:path*" ? true : regra.source === caminho;
    if (!serve) continue;
    for (const { key, value } of regra.headers)
      valem[key.toLowerCase()] = value;
  }
  return valem;
}

describe("o interruptor do service worker que a tela enxerga", () => {
  // A configuração lê a variável ao ser carregada: cada caso carrega de novo.
  async function com(valor: string | undefined) {
    vi.resetModules();
    if (valor === undefined) vi.stubEnv("BRIGADA_SW", undefined);
    else vi.stubEnv("BRIGADA_SW", valor);
    try {
      return (await import("../next.config")).default.env;
    } finally {
      vi.unstubAllEnvs();
    }
  }

  it("só a palavra exata liga", async () => {
    expect(await com("ligado")).toEqual({ NEXT_PUBLIC_BRIGADA_SW: "ligado" });
  });

  it.each([
    undefined,
    "",
    "LIGADO",
    "ligado ",
    "1",
    "true",
    "sim",
    "desligado",
  ])("publicar sem dizer nada, ou dizendo quase, nunca liga: %j", async (valor) => {
    expect(await com(valor)).toEqual({
      NEXT_PUBLIC_BRIGADA_SW: "desligado",
    });
  });
});

describe("cabeçalhos de /sw.js", () => {
  it("só existem a regra geral e a do service worker (o teste conhece as duas formas)", () => {
    expect(regras?.map((r) => r.source)).toEqual([
      "/:path*",
      "/sw.js",
      "/rondas/sem-sinal",
    ]);
  });

  it("nunca guardado, tipo JavaScript, sem adivinhação de tipo", () => {
    const c = cabecalhosDe("/sw.js");
    expect(c["cache-control"]).toBe("no-cache, no-store, must-revalidate");
    expect(c["content-type"]).toBe("application/javascript; charset=utf-8");
    // Herdado da regra geral: a regra do /sw.js não pode apagá-lo.
    expect(c["x-content-type-options"]).toBe("nosniff");
  });

  it("política de conteúdo própria, sem script solto na página", () => {
    const c = cabecalhosDe("/sw.js");
    expect(c["content-security-policy"]).toBe(
      "default-src 'self'; script-src 'self'",
    );
    // O controle: a das páginas é outra, e continua nas páginas.
    expect(cabecalhosDe("/rondas")["content-security-policy"]).toContain(
      "'unsafe-inline'",
    );
  });

  it("o navegador recusa registro com alcance maior que /rondas/", () => {
    expect(cabecalhosDe("/sw.js")["service-worker-allowed"]).toBe("/rondas/");
  });

  it("nenhuma página recebe os cabeçalhos do service worker", () => {
    for (const caminho of ["/rondas", "/rondas/sem-sinal", "/entrar"]) {
      const c = cabecalhosDe(caminho);
      expect(c["service-worker-allowed"]).toBeUndefined();
      expect(c["content-type"]).toBeUndefined();
    }
    // As outras páginas ficam com o cache que o Next decide.
    for (const caminho of ["/rondas", "/entrar", "/rondas/sem-sinal/x"]) {
      expect(cabecalhosDe(caminho)["cache-control"]).toBeUndefined();
    }
  });
});

describe("cabeçalhos da página da ronda sem sinal", () => {
  it("nenhum cache no caminho nem no navegador: só o service worker a guarda", () => {
    const c = cabecalhosDe("/rondas/sem-sinal");
    const partes = c["cache-control"].split(", ");
    expect(partes).toEqual(
      expect.arrayContaining(["private", "no-store", "max-age=0"]),
    );
    // Nada que deixe um cache compartilhado guardar.
    expect(c["cache-control"]).not.toMatch(/s-maxage|public|immutable/);
  });

  it("continua com a política de conteúdo das páginas, e não a do service worker", () => {
    const c = cabecalhosDe("/rondas/sem-sinal");
    expect(c["content-security-policy"]).toContain("'unsafe-inline'");
    expect(c["x-content-type-options"]).toBe("nosniff");
  });
});
