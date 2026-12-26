// As regras do cadastro de anunciantes que não dependem de banco. Os comandos
// do dono conferem tudo AQUI antes de gravar, com os mesmos limites das travas
// da migração 0042: erro do banco traz a linha inteira no detalhe, e ela iria
// parar no log do servidor de banco.

/** Lista fixa, como as permissões. Categoria nova pede migração (há CHECK). */
export const CATEGORIAS = [
  ["extintores", "Recarga e manutenção de extintores"],
  ["teste_hidrostatico", "Teste hidrostático"],
  ["mangueiras_hidrantes", "Mangueiras e hidrantes"],
  ["iluminacao_emergencia", "Iluminação de emergência"],
  ["sinalizacao", "Sinalização"],
  ["alarme_deteccao", "Alarme e detecção"],
  ["portas_corta_fogo", "Portas corta-fogo"],
  ["treinamento_brigada", "Treinamento de brigada"],
  ["regularizacao", "Projeto e regularização (PSCIP/AVCB)"],
  ["epi", "EPI"],
] as const;

export type Categoria = (typeof CATEGORIAS)[number][0];

/** Sigla e o código com que começam os municípios dela no IBGE. */
export const UFS: Readonly<Record<string, string>> = {
  RO: "11",
  AC: "12",
  AM: "13",
  RR: "14",
  PA: "15",
  AP: "16",
  TO: "17",
  MA: "21",
  PI: "22",
  CE: "23",
  RN: "24",
  PB: "25",
  PE: "26",
  AL: "27",
  SE: "28",
  BA: "29",
  MG: "31",
  ES: "32",
  RJ: "33",
  SP: "35",
  PR: "41",
  SC: "42",
  RS: "43",
  MS: "50",
  MT: "51",
  GO: "52",
  DF: "53",
};

export const MAXIMO_DE_AREAS = 100;

export const TAMANHOS = {
  nome: [2, 80],
  razaoSocial: [2, 160],
  contatoNome: [2, 80],
  // O máximo é o de `emailServe`; o mínimo ("a@b.co") deixa o vazio de fora.
  emailDePedidos: [6, 254],
  site: 200,
} as const;

/**
 * O CNPJ como se guarda (14 caracteres, maiúsculos, sem pontuação), ou null.
 * Desde julho de 2026 os 12 primeiros podem ter letras. Os dois dígitos são o
 * módulo 11 de sempre, com cada caractere valendo o código ASCII menos 48, o
 * que serve para o formato antigo e para o novo.
 */
export function lerCnpj(digitado: string): string | null {
  const cnpj = digitado.replace(/[\s./-]/g, "").toUpperCase();
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return null;
  // Os 14 iguais passam na conta.
  if (/^(.)\1{13}$/.test(cnpj)) return null;
  const digito = (ate: number) => {
    let soma = 0;
    // Pesos de 2 a 9, da direita para a esquerda, recomeçando.
    for (let i = ate - 1, peso = 2; i >= 0; i--) {
      soma += (cnpj.charCodeAt(i) - 48) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(cnpj[12]) && digito(13) === Number(cnpj[13])
    ? cnpj
    : null;
}

/** "1, 3" (os números da lista) nas chaves, na ordem da lista, sem repetir. */
export function lerCategorias(digitado: string): Categoria[] | null {
  const partes = digitado
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const numeros = partes.map((p) => (/^\d{1,2}$/.test(p) ? Number(p) : 0));
  if (!numeros.length || numeros.some((n) => !CATEGORIAS[n - 1])) return null;
  return CATEGORIAS.filter((_, i) => numeros.includes(i + 1)).map(([c]) => c);
}

/**
 * "MG, 3106200": UF inteira ou código de município do IBGE (7 dígitos). Do
 * município só se conferem o formato e a UF: não há lista de nomes ainda.
 */
export function lerAreas(digitado: string): string[] | null {
  const partes = digitado.split(",").map((p) => p.trim().toUpperCase());
  const codigos = [...new Set(partes.filter(Boolean))].sort();
  const vale = (c: string) =>
    Object.hasOwn(UFS, c) ||
    (/^\d{7}$/.test(c) && Object.values(UFS).includes(c.slice(0, 2)));
  return codigos.length &&
    codigos.length <= MAXIMO_DE_AREAS &&
    codigos.every(vale)
    ? codigos
    : null;
}

export const ehMunicipio = (codigo: string) => /^\d{7}$/.test(codigo);

/**
 * Pedaços de letras, números e hífen (nunca na ponta), separados por ponto: pelo
 * menos um ponto, e o último pedaço só de letras (ou um acento em punycode).
 * É o último pedaço que barra o IP: o `URL` reescreve toda forma disfarçada
 * (um número só, hexadecimal, octal, ponto no fim) nos quatro números.
 */
const NOME_PUBLICO =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]*[a-z0-9])$/;

/**
 * Terminações de rede interna ou reservadas, que nunca são site de ninguém.
 * "home.arpa" é barrado também sozinho: é o nome da própria rede de casa.
 */
const NOME_INTERNO =
  /(?:\.(?:localhost|local|internal|intranet|localdomain|private|test|invalid|example|lan|home|corp)|(?:^|\.)home\.arpa)$/;

/**
 * Só `https://` (a trava do banco também), para um nome público: um dia vira
 * link na tela de uma empresa. Sem IP, porta, usuário nem senha. Devolve o
 * endereço como o `URL` o escreve.
 */
export function lerSite(digitado: string): string | null {
  // O que vem entre "https://" e a primeira "/", "?" ou "#", como foi digitado:
  // o `URL` apaga a porta 443 e o "@" sem nome, e pula barra a mais.
  const servidor = /^https:\/\/([^/?#\s]+)\S*$/i.exec(digitado)?.[1];
  if (!servidor || servidor.includes("@") || servidor.includes(":"))
    return null;
  // Aspas, sinais de marcação, barra invertida e o que não se vê: em parte alguma.
  if (/["'`<>\\\p{Cc}\p{Cf}]/u.test(digitado)) return null;
  let url: URL;
  try {
    url = new URL(digitado);
  } catch {
    return null;
  }
  return NOME_PUBLICO.test(url.hostname) &&
    !NOME_INTERNO.test(url.hostname) &&
    url.href.length <= TAMANHOS.site
    ? url.href
    : null;
}

/** Só os dígitos, de 10 (fixo com DDD) a 13 (com o país). */
export function lerTelefone(digitado: string): string | null {
  if (!/^\+?[\d\s().-]+$/.test(digitado)) return null;
  const digitos = digitado.replace(/\D/g, "");
  return /^\d{10,13}$/.test(digitos) ? digitos : null;
}

/** "25/12/2026" em "2026-12-25". Data que não existe ou que ainda vem: null. */
export function lerData(
  digitado: string,
  hoje = hojeEmBrasilia(),
): string | null {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(digitado.trim());
  if (!partes) return null;
  const iso = `${partes[3]}-${partes[2]}-${partes[1]}`;
  const data = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== iso) {
    return null;
  }
  return iso >= "2000-01-01" && iso <= hoje ? iso : null;
}

const hojeEmBrasilia = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
