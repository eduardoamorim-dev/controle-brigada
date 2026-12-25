import { afterEach, describe, expect, it, vi } from "vitest";
import {
  conferirLista,
  conferirVersao,
  conteudoDoSw,
  DIAS_SEM_VER_O_SERVIDOR,
  DOCUMENTO,
  modoPedido,
  swQueDesliga,
  swQueGuarda,
  VISTO,
} from "./sw";

const SITE = "https://brigada.exemplo.test";
const A = "/_next/static/chunks/a1b2.js";
const B = "/_next/static/css/c3d4.css";

type Resposta = {
  status: number;
  type: string;
  redirected: boolean;
  url: string;
  marca?: string;
};
const boa = (caminho: string, extra: Partial<Resposta> = {}): Resposta => ({
  status: 200,
  type: "basic",
  redirected: false,
  url: SITE + caminho,
  ...extra,
});

/** A resposta que o próprio service worker monta (new Response). */
class RespostaFeita {
  status: number;
  constructor(
    public corpo: string,
    public opcoes: { status?: number; headers?: Record<string, string> } = {},
  ) {
    this.status = opcoes.status ?? 200;
  }
  text = async () => this.corpo;
  static redirect = (para: string, status: number) => ({
    desvio: para,
    status,
  });
  static error = () => ({ erro: true });
}
type Guardado = Resposta | RespostaFeita;

/** Um mundo de mentira para rodar o texto do service worker. */
function mundo(rede: (caminho: string, opcoes?: unknown) => Promise<Resposta>) {
  const ouvintes = new Map<string, (e: unknown) => void>();
  const guardados = new Map<string, Map<string, Guardado>>();
  const pedidos: { caminho: string; opcoes: unknown }[] = [];
  const aFazer: Promise<unknown>[] = [];
  const estado = { pulouAEspera: false, desregistrou: false };
  const self = {
    location: { origin: SITE },
    addEventListener: (nome: string, f: (e: unknown) => void) =>
      void ouvintes.set(nome, f),
    skipWaiting: () => {
      estado.pulouAEspera = true;
    },
    registration: {
      unregister: async () => {
        estado.desregistrou = true;
        return true;
      },
    },
  };
  const caches = {
    keys: async () => [...guardados.keys()],
    delete: async (nome: string) => guardados.delete(nome),
    open: async (nome: string) => {
      if (!guardados.has(nome)) guardados.set(nome, new Map());
      const c = guardados.get(nome) as Map<string, Guardado>;
      return {
        put: async (caminho: string, r: Guardado) => void c.set(caminho, r),
        match: async (caminho: string) => c.get(caminho),
      };
    },
  };
  const fetch = (alvo: string | { url: string }, opcoes?: unknown) => {
    const caminho =
      typeof alvo === "string" ? alvo : new URL(alvo.url).pathname;
    pedidos.push({ caminho, opcoes });
    return rede(caminho, opcoes);
  };
  const Response = RespostaFeita;
  return {
    estado,
    guardados,
    pedidos,
    ouvintes,
    rodar(fonte: string) {
      new Function("self", "caches", "fetch", "Response", "URL", fonte)(
        self,
        caches,
        fetch,
        Response,
        URL,
      );
      return this;
    },
    /** Dispara um evento de vida (install, activate) e espera o que ele pediu. */
    async viver(nome: string) {
      let espera: Promise<unknown> = Promise.resolve();
      ouvintes.get(nome)?.({
        waitUntil: (p: Promise<unknown>) => {
          espera = p;
        },
      });
      await espera;
    },
    /** Dispara um pedido e devolve o que o service worker respondeu, se algo. */
    async pedir(
      caminho: string,
      p: { method?: string; mode?: string; origem?: string } = {},
    ) {
      let resposta: Promise<unknown> | undefined;
      ouvintes.get("fetch")?.({
        waitUntil: (p: Promise<unknown>) => void aFazer.push(p),
        request: {
          method: p.method ?? "GET",
          mode: p.mode ?? "cors",
          url: (p.origem ?? SITE) + caminho,
        },
        respondWith: (r: Promise<unknown>) => {
          resposta = r;
        },
      });
      const veio = resposta === undefined ? "nao respondeu" : await resposta;
      // O que o service worker pediu para terminar depois de responder.
      await Promise.all(aFazer.splice(0));
      return veio;
    },
  };
}

const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
const guarda = () => swQueGuarda({ versao: "v2", estaticos: [A, B] });

describe("a lista fechada", () => {
  it("vazia derruba a publicação", () => {
    expect(() => conferirLista([])).toThrow(/vazia/);
  });

  it("endereço fora do permitido derruba a publicação", () => {
    for (const ruim of [
      "/painel",
      "/rondas/sem-sinal",
      "/_next/image?url=x",
      "/_next/static/chunks/a.js?v=1",
      "/_next/static/../../painel.js",
      "/_next/static//a.js",
      "https://outro.exemplo.test/_next/static/a.js",
      "/_next/static/media/foto.png",
      "/_next/static/chunks/a.js.map",
      "_next/static/chunks/a.js",
    ]) {
      expect(() => conferirLista([A, ruim]), ruim).toThrow(/fora da lista/);
    }
  });

  it("aceita js, css e fonte, sem repetir e em ordem", () => {
    expect(
      conferirLista([B, A, "/_next/static/media/geist.p.woff2", A]),
    ).toEqual([A, B, "/_next/static/media/geist.p.woff2"]);
  });

  it("a identificação da publicação só leva letras, números, - e _", () => {
    expect(conferirVersao("AbC-12_x")).toBe("AbC-12_x");
    for (const ruim of ["", "a b", "a/b", '"x"', "a".repeat(65)]) {
      expect(() => conferirVersao(ruim)).toThrow();
    }
  });
});

describe("qual versão a publicação leva", () => {
  it("sem dizer nada, ou com qualquer outro valor, é a que desliga", () => {
    for (const v of [undefined, "", "sim", "true", "LIGADO", "desligado"]) {
      expect(modoPedido(v)).toBe("desligado");
    }
    expect(modoPedido("ligado")).toBe("ligado");
  });

  it("o conteúdo é um ou outro, nunca os dois", () => {
    expect(conteudoDoSw({ modo: "desligado" })).toBe(swQueDesliga());
    const ligado = conteudoDoSw({
      modo: "ligado",
      versao: "v2",
      estaticos: [A],
    });
    expect(ligado).toBe(swQueGuarda({ versao: "v2", estaticos: [A] }));
    expect(ligado).not.toContain("unregister");
  });

  it("ligado com lista vazia ou ruim não gera nada", () => {
    expect(() =>
      conteudoDoSw({ modo: "ligado", versao: "v2", estaticos: [] }),
    ).toThrow();
    expect(() =>
      conteudoDoSw({ modo: "ligado", versao: "v2", estaticos: ["/painel"] }),
    ).toThrow();
  });
});

describe("o interruptor", () => {
  it("toma o lugar na hora, apaga todos os caches e se desregistra", async () => {
    const m = mundo(semRede).rodar(swQueDesliga());
    m.guardados.set("brigada-sem-sinal-v1", new Map());
    m.guardados.set("outro-cache", new Map());
    await m.viver("install");
    expect(m.estado.pulouAEspera).toBe(true);
    await m.viver("activate");
    expect([...m.guardados.keys()]).toEqual([]);
    expect(m.estado.desregistrou).toBe(true);
  });

  it("não responde a pedido nenhum nem busca nada", async () => {
    const m = mundo(semRede).rodar(swQueDesliga());
    await m.viver("install");
    await m.viver("activate");
    expect(m.ouvintes.has("fetch")).toBe(false);
    expect(m.pedidos).toEqual([]);
  });

  it("se desregistra mesmo se o aparelho não deixar apagar os caches", async () => {
    const m = mundo(semRede);
    const fonte = swQueDesliga();
    const ouvintes = new Map<string, (e: unknown) => void>();
    let desregistrou = false;
    new Function("self", "caches", fonte)(
      {
        addEventListener: (n: string, f: (e: unknown) => void) =>
          void ouvintes.set(n, f),
        skipWaiting: () => {},
        registration: {
          unregister: async () => {
            desregistrou = true;
          },
        },
      },
      { keys: () => Promise.reject(new Error("bloqueado")) },
    );
    let espera: Promise<unknown> = Promise.resolve();
    ouvintes.get("activate")?.({
      waitUntil: (p: Promise<unknown>) => {
        espera = p;
      },
    });
    await espera;
    expect(desregistrou).toBe(true);
    expect(m.pedidos).toEqual([]);
  });
});

describe("a versão que guarda: instalar", () => {
  it("busca o documento e cada estático sem credenciais e sem seguir desvio", async () => {
    const m = mundo(async (c) => boa(c)).rodar(guarda());
    await m.viver("install");
    expect(m.pedidos.map((p) => p.caminho).sort()).toEqual(
      [DOCUMENTO, A, B].sort(),
    );
    for (const p of m.pedidos) {
      expect(p.opcoes).toEqual({
        method: "GET",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      });
    }
    const cache = m.guardados.get("brigada-sem-sinal-v2");
    expect([...(cache?.keys() ?? [])].sort()).toEqual(
      [DOCUMENTO, A, B, VISTO].sort(),
    );
  });

  it("não espera as abas fecharem à força: sem skipWaiting", async () => {
    const m = mundo(async (c) => boa(c)).rodar(guarda());
    await m.viver("install");
    expect(m.estado.pulouAEspera).toBe(false);
    expect(guarda()).not.toContain("skipWaiting(");
  });

  it("documento que não é 200, do site, sem desvio e do endereço exato: não instala nem guarda o documento", async () => {
    const ruins: Partial<Resposta>[] = [
      { status: 302 },
      { status: 404 },
      { status: 500 },
      { type: "opaque" },
      { type: "opaqueredirect" },
      { type: "cors" },
      { redirected: true },
      { url: `${SITE}/entrar` },
    ];
    for (const ruim of ruins) {
      const m = mundo(async (c) =>
        c === DOCUMENTO ? boa(c, ruim) : boa(c),
      ).rodar(guarda());
      await expect(m.viver("install"), JSON.stringify(ruim)).rejects.toThrow();
      expect(
        m.guardados.get("brigada-sem-sinal-v2")?.has(DOCUMENTO) ?? false,
      ).toBe(false);
    }
  });

  it("sem rede na instalação: não instala", async () => {
    const m = mundo(semRede).rodar(guarda());
    await expect(m.viver("install")).rejects.toThrow();
  });

  it("um estático que falha derruba a instalação", async () => {
    const m = mundo(async (c) =>
      c === B ? boa(c, { status: 404 }) : boa(c),
    ).rodar(guarda());
    await expect(m.viver("install")).rejects.toThrow();
  });

  it("ao assumir, apaga só os caches das publicações anteriores", async () => {
    const m = mundo(async (c) => boa(c)).rodar(guarda());
    m.guardados.set("brigada-sem-sinal-v1", new Map());
    m.guardados.set("de-outra-coisa", new Map());
    await m.viver("install");
    await m.viver("activate");
    expect([...m.guardados.keys()].sort()).toEqual(
      ["brigada-sem-sinal-v2", "de-outra-coisa"].sort(),
    );
  });
});

describe("a versão que guarda: responder", () => {
  /** Instala com rede e depois troca a rede pela que o teste quer. */
  async function instalado(
    depois: (caminho: string) => Promise<Resposta>,
  ): Promise<ReturnType<typeof mundo>> {
    let rede: (c: string) => Promise<Resposta> = async (c) =>
      boa(c, { marca: "guardado" });
    const m = mundo((c) => rede(c)).rodar(guarda());
    await m.viver("install");
    await m.viver("activate");
    rede = depois;
    m.pedidos.length = 0;
    return m;
  }

  it("não toca em POST, nem com a rede caída", async () => {
    const m = await instalado(semRede);
    expect(await m.pedir("/rondas/abc", { method: "POST" })).toBe(
      "nao respondeu",
    );
    expect(await m.pedir(DOCUMENTO, { method: "POST", mode: "navigate" })).toBe(
      "nao respondeu",
    );
    expect(m.pedidos).toEqual([]);
  });

  it("não toca em pedido para outro site", async () => {
    const m = await instalado(semRede);
    expect(await m.pedir(A, { origem: "https://outro.exemplo.test" })).toBe(
      "nao respondeu",
    );
  });

  it("não toca em navegação fora de /rondas/", async () => {
    const m = await instalado(semRede);
    for (const c of ["/painel", "/entrar", "/rondas", "/", "/equipamentos/x"]) {
      expect(await m.pedir(c, { mode: "navigate" }), c).toBe("nao respondeu");
    }
  });

  it("com rede, a navegação em /rondas/ passa como o servidor respondeu", async () => {
    const doServidor = boa("/entrar", { status: 200, redirected: true });
    const m = await instalado(async () => doServidor);
    expect(await m.pedir("/rondas/abc", { mode: "navigate" })).toBe(doServidor);
    expect(await m.pedir(DOCUMENTO, { mode: "navigate" })).toBe(doServidor);
    const erro = boa("/rondas/abc", { status: 500 });
    const m2 = await instalado(async () => erro);
    expect(await m2.pedir("/rondas/abc", { mode: "navigate" })).toBe(erro);
  });

  it("sem rede, a página sem sessão vem do guardado", async () => {
    const m = await instalado(semRede);
    expect(await m.pedir(DOCUMENTO, { mode: "navigate" })).toMatchObject({
      marca: "guardado",
      url: SITE + DOCUMENTO,
    });
  });

  it("sem rede, outro endereço de /rondas/ é levado ao da página guardada", async () => {
    const m = await instalado(semRede);
    expect(await m.pedir("/rondas/abc-123", { mode: "navigate" })).toEqual({
      desvio: DOCUMENTO,
      status: 302,
    });
  });

  it("não responde à navegação interna do Next nem a dado de /rondas/", async () => {
    const m = await instalado(semRede);
    for (const c of [
      "/rondas/abc?_rsc=1",
      "/rondas/sem-sinal?_rsc=1",
      "/rondas/abc",
    ]) {
      expect(await m.pedir(c), c).toBe("nao respondeu");
    }
  });

  it("estático da lista: com rede vem da rede; sem rede, do guardado", async () => {
    const daRede = boa(A, { marca: "rede" });
    const m = await instalado(async () => daRede);
    expect(await m.pedir(A)).toBe(daRede);
    const m2 = await instalado(semRede);
    expect(await m2.pedir(A)).toMatchObject({ marca: "guardado" });
  });

  it("estático fora da lista, ou com consulta, segue para a rede sem tocar", async () => {
    const m = await instalado(semRede);
    expect(await m.pedir("/_next/static/chunks/outro.js")).toBe(
      "nao respondeu",
    );
    expect(await m.pedir(`${A}?v=2`)).toBe("nao respondeu");
    expect(await m.pedir("/_next/image?url=foto")).toBe("nao respondeu");
  });

  it("sem o guardado e sem rede, responde erro, não inventa página", async () => {
    const m = await instalado(semRede);
    const cache = m.guardados.get("brigada-sem-sinal-v2");
    cache?.delete(DOCUMENTO);
    cache?.delete(A);
    expect(await m.pedir(DOCUMENTO, { mode: "navigate" })).toEqual({
      erro: true,
    });
    expect(await m.pedir(A)).toEqual({ erro: true });
  });
});

describe("a versão que guarda: cópia velha demais", () => {
  const DIA = 24 * 60 * 60 * 1000;
  const T0 = new Date("2026-03-10T12:00:00Z").getTime();
  afterEach(() => vi.useRealTimers());

  /** Instala em T0 com rede; depois a rede cai. */
  async function instaladoEmT0() {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    let rede: (c: string) => Promise<Resposta> = async (c) =>
      boa(c, { marca: "guardado" });
    const m = mundo((c) => rede(c)).rodar(guarda());
    await m.viver("install");
    await m.viver("activate");
    return {
      m,
      cair: () => {
        rede = semRede;
      },
      voltar: () => {
        rede = async (c) => boa(c, { marca: "rede" });
      },
    };
  }

  it("dentro do prazo, sem rede, a página guardada abre", async () => {
    const { m, cair } = await instaladoEmT0();
    cair();
    vi.setSystemTime(T0 + DIAS_SEM_VER_O_SERVIDOR * DIA - 1000);
    expect(await m.pedir(DOCUMENTO, { mode: "navigate" })).toMatchObject({
      marca: "guardado",
    });
  });

  it("passado o prazo, sem rede, pede internet em vez de abrir", async () => {
    const { m, cair } = await instaladoEmT0();
    cair();
    vi.setSystemTime(T0 + DIAS_SEM_VER_O_SERVIDOR * DIA + 1000);
    for (const c of [DOCUMENTO, "/rondas/abc-123"]) {
      const veio = (await m.pedir(c, { mode: "navigate" })) as RespostaFeita;
      expect(veio.status, c).toBe(503);
      expect(veio.corpo).toContain("Abra com internet para atualizar");
      // Texto fixo: sem script e sem dado de ninguém.
      expect(veio.corpo).not.toContain("<script");
    }
  });

  it("cada página de /rondas/ que a rede responde renova o prazo", async () => {
    const { m, cair, voltar } = await instaladoEmT0();
    vi.setSystemTime(T0 + 5 * DIA);
    voltar();
    expect(await m.pedir("/rondas/abc", { mode: "navigate" })).toMatchObject({
      marca: "rede",
    });
    cair();
    // 11 dias depois de instalar, 6 depois de ver o servidor: ainda abre.
    vi.setSystemTime(T0 + 11 * DIA);
    expect(await m.pedir(DOCUMENTO, { mode: "navigate" })).toMatchObject({
      marca: "guardado",
    });
    vi.setSystemTime(T0 + 13 * DIA);
    expect(
      ((await m.pedir(DOCUMENTO, { mode: "navigate" })) as RespostaFeita)
        .status,
    ).toBe(503);
  });

  it("sem a hora anotada, ou com ela ilegível, vale como velha", async () => {
    for (const estrago of ["apagar", "lixo"]) {
      const { m, cair } = await instaladoEmT0();
      cair();
      const cache = m.guardados.get("brigada-sem-sinal-v2");
      if (estrago === "apagar") cache?.delete(VISTO);
      else cache?.set(VISTO, new RespostaFeita("não é número"));
      expect(
        ((await m.pedir(DOCUMENTO, { mode: "navigate" })) as RespostaFeita)
          .status,
        estrago,
      ).toBe(503);
    }
  });

  it("não conseguir anotar a hora não derruba a resposta da rede", async () => {
    const { m, voltar } = await instaladoEmT0();
    voltar();
    const cache = m.guardados.get("brigada-sem-sinal-v2");
    if (cache) {
      cache.set = () => {
        throw new Error("sem espaço");
      };
    }
    expect(await m.pedir("/rondas/abc", { mode: "navigate" })).toMatchObject({
      marca: "rede",
    });
  });
});
