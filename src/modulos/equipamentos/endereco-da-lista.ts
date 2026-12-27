import { ehId } from "@/modulos/comum/id";
import { cpfValido } from "@/modulos/identidade/cpf";
import {
  COLUNAS_DE_ORDEM,
  GRUPOS_DE_PRAZO,
  type GrupoDePrazo,
  type OrdemDaLista,
  SITUACOES,
  type Situacao,
  TIPOS,
  type Tipo,
} from "./regras";

// O estado da lista única de equipamentos mora no endereço: filtros, aba,
// ordem, página e o item aberto na janela. Assim o link abre a mesma lista, o
// "voltar" do navegador funciona e a página é montada no servidor. Sem banco e
// sem `server-only`: a tela usa as duas funções para ler e para montar links.
//
// A busca por texto também vai no endereço. Ela procura no código, no ponto
// de referência e no selo do equipamento: nenhum é dado de pessoa. O texto
// passa pela mesma limpeza da consulta (`limparBusca`), aqui e lá.
//
// Menos quando o texto traz um CPF: CPF nunca vai para o endereço. Aqui não
// dá para tirar os algarismos, como na busca de Pessoas, porque código e selo
// são feitos deles. Então a busca com CPF fica só na tela
// (`buscaVaiAoEndereco`): continua buscando, mas não é escrita no endereço, e
// a que vier num endereço é descartada.

/** O tamanho máximo da busca por texto. */
export const BUSCA_MAXIMA = 100;

/**
 * A limpeza da busca por texto, uma só para o endereço e para a consulta. Sem
 * caractere de controle (o Postgres recusa o nulo com erro), sem espaço nas
 * pontas e com tamanho limitado. O que não for texto é busca vazia.
 */
export const limparBusca = (valor: unknown): string =>
  typeof valor === "string"
    ? valor
        .replace(/\p{Cc}/gu, "")
        .trim()
        .slice(0, BUSCA_MAXIMA)
    : "";

/**
 * Esta busca pode ser escrita no endereço? Não, se nela houver um CPF. Olha só
 * os algarismos, na ordem em que aparecem, sem se importar com o que há entre
 * eles: ponto, espaço, barra, travessão, caractere que não se vê ou letra não
 * escondem um CPF. Se alguma sequência de onze algarismos seguidos, dentro de
 * uma mais longa também, tiver os dois dígitos verificadores certos (o
 * validador é o do cadastro), a busca não vai. Onze algarismos com dígito
 * errado são número de selo, e vão.
 *
 * Erra para o lado seguro: cerca de um em cada cem números de onze algarismos
 * passa na conta do CPF, e código comprido tem mais de uma sequência. O custo
 * é só o link não guardar aquela busca; na tela ela continua buscando.
 */
export const buscaVaiAoEndereco = (busca: unknown): boolean => {
  // NFKC: algarismo de largura dupla e parecidos viram o algarismo comum.
  const algarismos = limparBusca(busca).normalize("NFKC").replace(/\D/g, "");
  for (let i = 0; i + 11 <= algarismos.length; i++) {
    if (cpfValido(algarismos.slice(i, i + 11))) return false;
  }
  return true;
};

/** A busca como o endereço a aceita: limpa, e vazia se trouxer um CPF. */
const buscaDoEndereco = (valor: unknown) =>
  buscaVaiAoEndereco(valor) ? limparBusca(valor) : "";

export type EstadoDaLista = {
  /** Null: as seis famílias juntas. */
  tipo: Tipo | null;
  unidadeId: string | null;
  edificacaoId: string | null;
  localId: string | null;
  /** Null: em uso e em manutenção. */
  situacao: Situacao | null;
  /**
   * Pedaço do código, do ponto de referência ou do selo. Vazio: sem busca. O
   * que se lê do endereço nunca traz CPF; a tela pode guardar aqui uma busca
   * que `buscaVaiAoEndereco` recusa, e `enderecoDaLista` não a escreve.
   */
  busca: string;
  /** A aba: a situação da etiqueta da linha. Null: todos. */
  aba: GrupoDePrazo | null;
  /** Null: a ordem padrão, o mais urgente primeiro. */
  ordem: OrdemDaLista | null;
  /** Começa em 0. No endereço aparece a partir de 1. */
  pagina: number;
  /** O equipamento aberto na janela. */
  item: string | null;
};

export const LISTA_SEM_FILTRO: EstadoDaLista = {
  tipo: null,
  unidadeId: null,
  edificacaoId: null,
  localId: null,
  situacao: null,
  busca: "",
  aba: null,
  ordem: null,
  pagina: 0,
  item: null,
};

/**
 * As chaves que este leitor lê e este montador escreve. Quem põe a lista
 * dentro de outra tela (a aba Equipamentos da ficha do prédio) não pode usar
 * nenhuma delas para outra coisa no mesmo endereço.
 */
export const CHAVES_DA_LISTA = [
  "tipo",
  "unidade",
  "predio",
  "local",
  "situacao",
  "busca",
  "aba",
  "ordem",
  "sentido",
  "pagina",
  "item",
] as const;

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

const id = (valor: string | string[] | undefined) => {
  const lido = um(valor);
  return ehId(lido) ? lido.toLowerCase() : null;
};

/**
 * Lê o endereço. Tudo vem do navegador: o que não for de uma lista fechada, ou
 * não for um id, é ignorado, sem erro.
 */
export function lerEstadoDaLista(parametros: Parametros): EstadoDaLista {
  const coluna = COLUNAS_DE_ORDEM.find((c) => c === um(parametros.ordem));
  // Só algarismos: `Number` aceitaria "1e3" e "0x10".
  const escrita = um(parametros.pagina) ?? "";
  const pagina = /^\d{1,9}$/.test(escrita) ? Number(escrita) : 0;
  return {
    tipo: TIPOS.find((t) => t === um(parametros.tipo)) ?? null,
    unidadeId: id(parametros.unidade),
    edificacaoId: id(parametros.predio),
    localId: id(parametros.local),
    situacao: SITUACOES.find((s) => s === um(parametros.situacao)) ?? null,
    busca: buscaDoEndereco(um(parametros.busca)),
    aba: GRUPOS_DE_PRAZO.find((g) => g === um(parametros.aba)) ?? null,
    ordem: coluna
      ? {
          por: coluna,
          sentido: um(parametros.sentido) === "desc" ? "desc" : "asc",
        }
      : null,
    // A mesma faixa que a consulta aceita.
    pagina:
      Number.isInteger(pagina) && pagina >= 1
        ? Math.min(pagina - 1, 100_000)
        : 0,
    item: id(parametros.item),
  };
}

/**
 * O endereço de um estado, só com o que foge do padrão e sempre na mesma
 * ordem (o mesmo estado dá o mesmo endereço). Mudar filtro, aba ou ordem é de
 * quem chama voltar a página a zero.
 */
export function enderecoDaLista(
  estado: Partial<EstadoDaLista>,
  base = "/equipamentos",
): string {
  const e = { ...LISTA_SEM_FILTRO, ...estado };
  const pares: [string, string | null][] = [
    ["tipo", e.tipo],
    ["unidade", e.unidadeId],
    ["predio", e.edificacaoId],
    ["local", e.localId],
    ["situacao", e.situacao],
    ["busca", buscaDoEndereco(e.busca) || null],
    ["aba", e.aba],
    ["ordem", e.ordem?.por ?? null],
    ["sentido", e.ordem?.sentido === "desc" ? "desc" : null],
    ["pagina", e.pagina > 0 ? String(e.pagina + 1) : null],
    ["item", e.item],
  ];
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  if (!busca) return base;
  // A base pode já ter busca (a ficha do prédio, com `?ver=equipamentos`): aí
  // os filtros entram depois, sem um segundo "?".
  return `${base}${base.includes("?") ? "&" : "?"}${busca}`;
}
