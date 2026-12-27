import { ehId } from "@/modulos/comum/id";
import { buscaVaiAoEndereco } from "@/modulos/equipamentos/endereco-da-lista";
import { TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import {
  GRAVIDADES,
  type Gravidade,
  SITUACOES_DA_NC,
  type SituacaoDaNc,
} from "./regras";

// O estado da lista de Não-conformidades mora no endereço: a aba (situação),
// a busca, os filtros, os três atalhos, a página e a não-conformidade aberta
// na janela. Sem banco e sem `server-only`: a tela usa as mesmas funções para
// ler e para montar links.
//
// As chaves são as de sempre (`situacao`, `unidade`, `minhas`, ...): o Início
// e outras telas já escrevem links com elas.
//
// Tudo vem do navegador: o que não for de uma lista fechada, ou não for um id,
// é ignorado, sem erro.
//
// A busca é por número, código ou problema, e vai no endereço. Um CPF digitado
// ali NÃO vai: o endereço fica no histórico do navegador e em registro de
// servidor. A regra é a mesma de Equipamentos (`buscaVaiAoEndereco`).

/** O mesmo corte que a consulta faz na busca. */
export const BUSCA_MAXIMA_DE_NC = 80;
/** A última página que a consulta aceita. */
export const PAGINA_MAXIMA_DE_NC = 400;

export type EstadoDeNc = {
  /** A aba. Null: abertas e em atendimento, juntas. */
  situacao: SituacaoDaNc | null;
  /** Já limpa. Vazia: sem busca. */
  busca: string;
  gravidade: Gravidade | null;
  tipo: Tipo | null;
  unidadeId: string | null;
  edificacaoId: string | null;
  responsavelId: string | null;
  /** Os três atalhos: no endereço, só o valor `1` liga. */
  minhas: boolean;
  vencidas: boolean;
  semResponsavel: boolean;
  /** Começa em 0, também no endereço (como a tela sempre escreveu). */
  pagina: number;
  /** A não-conformidade aberta na janela. */
  item: string | null;
};

export const NC_SEM_FILTRO: EstadoDeNc = {
  situacao: null,
  busca: "",
  gravidade: null,
  tipo: null,
  unidadeId: null,
  edificacaoId: null,
  responsavelId: null,
  minhas: false,
  vencidas: false,
  semResponsavel: false,
  pagina: 0,
  item: null,
};

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

const id = (valor: unknown) => (ehId(valor) ? valor.toLowerCase() : null);

/** A busca como a consulta a usa: sem caractere de controle, aparada, cortada. */
const limpar = (valor: unknown) =>
  (typeof valor === "string" ? valor : "")
    .replace(/\p{Cc}/gu, "")
    .trim()
    .slice(0, BUSCA_MAXIMA_DE_NC);

/**
 * A busca que pode ir ao endereço: limpa, e vazia se parecer CPF. A conta do
 * CPF é a de Equipamentos (`buscaVaiAoEndereco`), e olha o texto INTEIRO, antes
 * do corte: um CPF depois do octogésimo caractere também derruba a busca.
 */
const buscaDoEndereco = (valor: unknown) =>
  buscaVaiAoEndereco(valor) ? limpar(valor) : "";

/**
 * Deixa o estado coerente, na leitura e na escrita. Refaz cada campo pela
 * lista fechada: quem monta o endereço pode ter um estado que não veio do
 * leitor.
 */
function fechar(e: EstadoDeNc): EstadoDeNc {
  return {
    situacao: SITUACOES_DA_NC.find((s) => s === e.situacao) ?? null,
    busca: buscaDoEndereco(e.busca),
    gravidade: GRAVIDADES.find((g) => g === e.gravidade) ?? null,
    tipo: TIPOS.find((t) => t === e.tipo) ?? null,
    unidadeId: id(e.unidadeId),
    edificacaoId: id(e.edificacaoId),
    responsavelId: id(e.responsavelId),
    minhas: e.minhas === true,
    vencidas: e.vencidas === true,
    semResponsavel: e.semResponsavel === true,
    pagina:
      typeof e.pagina === "number" && Number.isInteger(e.pagina) && e.pagina > 0
        ? Math.min(e.pagina, PAGINA_MAXIMA_DE_NC)
        : 0,
    item: id(e.item),
  };
}

export function lerEstadoDeNc(parametros: Parametros): EstadoDeNc {
  // Só algarismos: `Number` aceitaria "1e3" e "0x10".
  const escrita = um(parametros.pagina) ?? "";
  return fechar({
    situacao: um(parametros.situacao) as SituacaoDaNc,
    busca: um(parametros.busca) ?? "",
    gravidade: um(parametros.gravidade) as Gravidade,
    tipo: um(parametros.tipo) as Tipo,
    unidadeId: um(parametros.unidade) ?? null,
    edificacaoId: um(parametros.edificacao) ?? null,
    responsavelId: um(parametros.responsavel) ?? null,
    minhas: um(parametros.minhas) === "1",
    vencidas: um(parametros.vencidas) === "1",
    semResponsavel: um(parametros.sem_responsavel) === "1",
    pagina: /^\d{1,9}$/.test(escrita) ? Number(escrita) : 0,
    item: um(parametros.item) ?? null,
  });
}

/**
 * O endereço de um estado, só com o que foge do padrão e sempre na mesma
 * ordem. Cada valor é escapado. Mudar de aba, de filtro ou de busca é de quem
 * chama voltar a página a zero.
 */
export function enderecoDeNc(estado: Partial<EstadoDeNc> = {}): string {
  const e = fechar({ ...NC_SEM_FILTRO, ...estado });
  const pares: [string, string | null][] = [
    ["situacao", e.situacao],
    ["busca", e.busca || null],
    ["gravidade", e.gravidade],
    ["tipo", e.tipo],
    ["unidade", e.unidadeId],
    ["edificacao", e.edificacaoId],
    ["responsavel", e.responsavelId],
    ["minhas", e.minhas ? "1" : null],
    ["vencidas", e.vencidas ? "1" : null],
    ["sem_responsavel", e.semResponsavel ? "1" : null],
    ["pagina", e.pagina > 0 ? String(e.pagina) : null],
    ["item", e.item],
  ];
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `/nao-conformidades?${busca}` : "/nao-conformidades";
}

/**
 * Para o desvio de quem chega com um CPF na busca (link colado, histórico): o
 * endereço limpo, sem a busca e com o resto. Null: a busca do endereço pode
 * ficar, não há o que desviar.
 *
 * Olha TODOS os valores da chave (`?busca=a&busca=<cpf>`: o leitor só usa o
 * primeiro, mas o segundo também está na barra) e o texto inteiro de cada um,
 * antes do corte.
 */
export function enderecoDeNcSemCpf(parametros: Parametros): string | null {
  const escritas = parametros.busca;
  const todas = Array.isArray(escritas) ? escritas : [escritas];
  if (todas.every((valor) => buscaVaiAoEndereco(valor))) return null;
  return enderecoDeNc(lerEstadoDeNc(parametros));
}

/**
 * Para onde vai o endereço antigo do detalhe, `/nao-conformidades/<id>`: a
 * lista com a janela aberta, guardando os filtros que vierem na busca. Id
 * torto cai na lista.
 */
export function enderecoNovoDoDetalheDeNc(
  naoConformidadeId: string,
  parametros: Parametros = {},
): string {
  return enderecoDeNc({
    ...lerEstadoDeNc(parametros),
    item: naoConformidadeId,
  });
}
