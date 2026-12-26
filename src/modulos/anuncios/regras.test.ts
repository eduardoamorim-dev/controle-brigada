import { describe, expect, it } from "vitest";
import { temCpf } from "@/modulos/comum/tem-cpf";
import {
  CATEGORIAS,
  lerAreas,
  lerCategorias,
  lerCnpj,
  lerData,
  lerSite,
  lerTelefone,
  MAXIMO_DE_AREAS,
  UFS,
} from "./regras";

describe("CNPJ", () => {
  it.each([
    // O exemplo da Receita para o formato com letras.
    ["12.ABC.345/01DE-35", "12ABC34501DE35"],
    ["12abc34501de35", "12ABC34501DE35"],
    ["11.222.333/0001-81", "11222333000181"],
    [" 11222333000181 ", "11222333000181"],
  ])("aceita %s", (digitado, guardado) => {
    expect(lerCnpj(digitado)).toBe(guardado);
  });

  it.each([
    ["primeiro dígito errado", "11222333000171"],
    ["segundo dígito errado", "11222333000182"],
    ["com letras e dígito errado", "12ABC34501DE36"],
    ["os 14 iguais", "00000000000000"],
    ["13 caracteres", "1122233300018"],
    ["15 caracteres", "112223330001811"],
    ["letra no lugar do dígito", "12ABC34501DE3A"],
    ["outro sinal", "11222333_00181"],
    ["vazio", ""],
  ])("recusa %s", (_nome, digitado) => {
    expect(lerCnpj(digitado)).toBeNull();
  });
});

describe("categorias e áreas", () => {
  it("lê os números da lista, sem repetir e na ordem dela", () => {
    expect(CATEGORIAS).toHaveLength(10);
    expect(lerCategorias("10, 1,1")).toEqual(["extintores", "epi"]);
  });

  it.each(["", "0", "11", "1,a", "1;2", "-1"])("recusa %j", (digitado) => {
    expect(lerCategorias(digitado)).toBeNull();
  });

  it("lê UF e município, sem repetir", () => {
    expect(Object.keys(UFS)).toHaveLength(27);
    expect(lerAreas("mg, 3106200, MG")).toEqual(["3106200", "MG"]);
  });

  it.each([
    "",
    "XX",
    "MG, XX",
    "310620",
    "31062000",
    // Prefixo de UF que não existe.
    "9900000",
    "1000000",
    "Belo Horizonte",
  ])("recusa a área %j", (digitado) => {
    expect(lerAreas(digitado)).toBeNull();
  });

  it("tem um teto de áreas", () => {
    const muitas = (n: number) =>
      Array.from({ length: n }, (_, i) => `31${10000 + i}`).join(",");
    expect(lerAreas(muitas(MAXIMO_DE_AREAS))).toHaveLength(MAXIMO_DE_AREAS);
    expect(lerAreas(muitas(MAXIMO_DE_AREAS + 1))).toBeNull();
  });
});

describe("site, telefone e data", () => {
  it("só https, sem usuário nem senha", () => {
    expect(lerSite("https://exemplo.test")).toBe("https://exemplo.test/");
    expect(lerSite("HTTPS://Exemplo.test/a?b=1")).toBe(
      "https://exemplo.test/a?b=1",
    );
  });

  it("aceita hífen, número e acento no nome (que vira punycode)", () => {
    expect(lerSite("https://a-1.exemplo.test:8443/x#y")).toBe(
      "https://a-1.exemplo.test:8443/x#y",
    );
    expect(lerSite("https://extinção.test")).toBe(
      "https://xn--extino-7ta5a.test/",
    );
  });

  it.each([
    "http://exemplo.test",
    "exemplo.test",
    "javascript:alert(1)",
    "https://usuario@exemplo.test",
    "https://usuario:senha@exemplo.test",
    "https://localhost",
    // O `URL` aceita aspas e outros sinais no nome do servidor.
    'https://".co/',
    "https://a'b.co/",
    "https://a`b.co/",
    "https://a_b.co/",
    "https://a{b}.co/",
    "https://-exemplo.test",
    "https://exemplo-.test",
    "https://exemplo..test",
    "https://exemplo.test.",
    "https://[::1]/",
    // Também depois do nome do servidor: um dia vai para dentro de um link.
    'https://exemplo.test/"onmouseover=x',
    "https://exemplo.test/<b>",
    "https://exemplo.test/a\\b",
    "https://exemplo.test/\u0007",
    "https://exem\u200bplo.test",
    "https://exemplo.test/a b",
    "https:exemplo.test",
    `https://exemplo.test/${"a".repeat(200)}`,
  ])("recusa o site %s", (digitado) => {
    expect(lerSite(digitado)).toBeNull();
  });

  it("guarda só os dígitos do telefone", () => {
    expect(lerTelefone("+55 (31) 98888-7777")).toBe("5531988887777");
    expect(lerTelefone("31 3333.4444")).toBe("3133334444");
    for (const ruim of ["999999999", "1".repeat(14), "31 9888a7777", ""]) {
      expect(lerTelefone(ruim), ruim).toBeNull();
    }
  });

  it("lê a data que existe e que já chegou", () => {
    expect(lerData("29/02/2024", "2026-12-26")).toBe("2024-02-29");
    expect(lerData("26/12/2026", "2026-12-26")).toBe("2026-12-26");
    for (const ruim of [
      "27/12/2026",
      "29/02/2026",
      "31/04/2026",
      "2026-12-01",
      "1/1/2026",
      "01/01/1999",
    ]) {
      expect(lerData(ruim, "2026-12-26"), ruim).toBeNull();
    }
  });
});

describe("CPF no meio de um nome", () => {
  it.each([
    "Maria de Exemplo 123.456.789-09",
    "MARIA DE EXEMPLO 12345678909",
    "Maria 123 456 789 09 ME",
  ])("acha em %j", (texto) => {
    expect(temCpf(texto)).toBe(true);
  });

  it.each([
    "Extintores 24 Horas",
    "Loja 123456789012",
    "11.222.333/0001-81",
  ])("não acha em %j", (texto) => {
    expect(temCpf(texto)).toBe(false);
  });
});
