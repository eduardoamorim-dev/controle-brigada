import { ehId } from "@/modulos/comum/id";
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
// A busca por texto NÃO vai no endereço, como já é hoje: fica só na tela.

export type EstadoDaLista = {
  /** Null: as seis famílias juntas. */
  tipo: Tipo | null;
  unidadeId: string | null;
  edificacaoId: string | null;
  localId: string | null;
  /** Null: em uso e em manutenção. */
  situacao: Situacao | null;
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
  aba: null,
  ordem: null,
  pagina: 0,
  item: null,
};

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
    ["aba", e.aba],
    ["ordem", e.ordem?.por ?? null],
    ["sentido", e.ordem?.sentido === "desc" ? "desc" : null],
    ["pagina", e.pagina > 0 ? String(e.pagina + 1) : null],
    ["item", e.item],
  ];
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `${base}?${busca}` : base;
}
