import { ehId } from "@/modulos/comum/id";
import {
  type EstadoDaLista,
  lerEstadoDaLista,
} from "@/modulos/equipamentos/endereco-da-lista";
import {
  CHAVES_DOS_TIPOS,
  SITUACOES,
  type SituacaoDoDocumento,
  type TipoDeDocumento,
} from "@/modulos/regularizacao/regras";

// O estado das telas de Prédios mora no endereço: a aba, os filtros, a página
// e a janela aberta. Assim o link abre a mesma tela e o "voltar" do navegador
// funciona. Sem banco e sem `server-only`: a tela usa as mesmas funções para
// ler e para montar links.
//
// São dois endereços, cada um com seu estado:
//   /predios        a lista, com as abas Prédios, Documentos e Processos
//   /predios/<id>   a ficha de um prédio, com sete abas
//
// Tudo vem do navegador: o que não for de uma lista fechada, ou não for um id,
// é ignorado, sem erro. Nenhuma chave leva dado de pessoa.
//
// AS CHAVES DA FICHA NÃO SÃO AS DA LISTA. A aba Equipamentos da ficha mostra a
// lista de Equipamentos, que lê o MESMO endereço com o leitor dela
// (`equipamentos/endereco-da-lista`). Se a ficha usasse `aba`, `tipo`,
// `situacao` ou `pagina`, os dois leitores brigariam pela mesma chave. Por
// isso, na ficha, a aba é `ver`, o tipo de documento é `tipo-doc`, a situação é
// `estado` e a página é `pag`. Um teste confere que nenhuma chave da ficha é
// chave de Equipamentos.

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

const id = (valor: unknown) => (ehId(valor) ? valor.toLowerCase() : null);

/** Só algarismos: `Number` aceitaria "1e3" e "0x10". No endereço começa em 1. */
const lerPagina = (valor: string | undefined) =>
  /^\d{1,9}$/.test(valor ?? "") ? Number(valor) - 1 : 0;

/** A mesma faixa que as consultas aceitam. */
const fecharPagina = (pagina: unknown) =>
  typeof pagina === "number" && Number.isInteger(pagina) && pagina > 0
    ? Math.min(pagina, 100_000)
    : 0;

const montar = (base: string, pares: [string, string | null][]) => {
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `${base}?${busca}` : base;
};

/**
 * O filtro de situação dos documentos: uma situação, ou "todos" (com os
 * substituídos e os arquivados). Sem nada, só os em vigor. Nos processos só
 * existe "todos" (com os arquivados).
 */
export type SituacaoNoFiltro = SituacaoDoDocumento | "todos";
const SITUACOES_NO_FILTRO: readonly SituacaoNoFiltro[] = [
  ...SITUACOES,
  "todos",
];

const lerTipo = (valor: unknown) =>
  CHAVES_DOS_TIPOS.find((t) => t === valor) ?? null;
const lerSituacao = (valor: unknown) =>
  SITUACOES_NO_FILTRO.find((s) => s === valor) ?? null;

// ---------------------------------------------------------------------------
// A lista: /predios
// ---------------------------------------------------------------------------

export const ABAS_DE_PREDIOS = ["predios", "documentos", "processos"] as const;
export type AbaDePredios = (typeof ABAS_DE_PREDIOS)[number];

export const JANELAS_DE_ADICIONAR = ["edificacao", "unidade"] as const;
export type JanelaDeAdicionar = (typeof JANELAS_DE_ADICIONAR)[number];

export type EstadoDePredios = {
  aba: AbaDePredios;
  /** "Arquivados" aberto. Só na aba Prédios. */
  arquivados: boolean;
  /** O filtro de prédio das abas Documentos e Processos. */
  edificacaoId: string | null;
  /** Só na aba Documentos. */
  tipo: TipoDeDocumento | null;
  /** Na aba Documentos, qualquer uma; na de Processos, só "todos". */
  situacao: SituacaoNoFiltro | null;
  /** Das abas Documentos e Processos. Começa em 0; no endereço, em 1. */
  pagina: number;
  /** A janela de adicionar. Só na aba Prédios. */
  adicionar: JanelaDeAdicionar | null;
  /** A unidade em que a edificação nova já vem. Só com `adicionar` edificação. */
  unidadeId: string | null;
  /** O documento aberto na janela. */
  documento: string | null;
  /** O processo aberto na janela. */
  processo: string | null;
};

export const PREDIOS_SEM_FILTRO: EstadoDePredios = {
  aba: "predios",
  arquivados: false,
  edificacaoId: null,
  tipo: null,
  situacao: null,
  pagina: 0,
  adicionar: null,
  unidadeId: null,
  documento: null,
  processo: null,
};

/**
 * Deixa o estado coerente, na leitura e na escrita: cada filtro só vale na aba
 * dele, e só uma janela mora no endereço (documento, depois processo, depois
 * adicionar). Refaz cada campo pela lista fechada: quem monta o endereço pode
 * ter um estado que não veio do leitor.
 */
function fecharLista(e: EstadoDePredios): EstadoDePredios {
  const aba = ABAS_DE_PREDIOS.find((a) => a === e.aba) ?? "predios";
  const comFiltro = aba !== "predios";
  const situacao = lerSituacao(e.situacao);
  const documento = id(e.documento);
  const processo = documento ? null : id(e.processo);
  const adicionar =
    aba === "predios" && !documento && !processo
      ? (JANELAS_DE_ADICIONAR.find((j) => j === e.adicionar) ?? null)
      : null;
  return {
    aba,
    arquivados: aba === "predios" && e.arquivados === true,
    edificacaoId: comFiltro ? id(e.edificacaoId) : null,
    tipo: aba === "documentos" ? lerTipo(e.tipo) : null,
    situacao:
      aba === "documentos"
        ? situacao
        : aba === "processos" && situacao === "todos"
          ? "todos"
          : null,
    pagina: comFiltro ? fecharPagina(e.pagina) : 0,
    adicionar,
    unidadeId: adicionar === "edificacao" ? id(e.unidadeId) : null,
    documento,
    processo,
  };
}

export function lerEstadoDePredios(parametros: Parametros): EstadoDePredios {
  return fecharLista({
    aba: um(parametros.aba) as AbaDePredios,
    arquivados: um(parametros.arquivados) === "1",
    edificacaoId: um(parametros.predio) ?? null,
    tipo: um(parametros.tipo) as TipoDeDocumento,
    situacao: um(parametros.situacao) as SituacaoNoFiltro,
    pagina: lerPagina(um(parametros.pagina)),
    adicionar: um(parametros.adicionar) as JanelaDeAdicionar,
    unidadeId: um(parametros.unidade) ?? null,
    documento: um(parametros.documento) ?? null,
    processo: um(parametros.processo) ?? null,
  });
}

/**
 * O endereço de um estado da lista, só com o que foge do padrão e sempre na
 * mesma ordem. Mudar de aba ou de filtro é de quem chama voltar a página a
 * zero.
 */
export function enderecoDePredios(
  estado: Partial<EstadoDePredios> = {},
): string {
  const e = fecharLista({ ...PREDIOS_SEM_FILTRO, ...estado });
  return montar("/predios", [
    ["aba", e.aba === "predios" ? null : e.aba],
    ["arquivados", e.arquivados ? "1" : null],
    ["predio", e.edificacaoId],
    ["tipo", e.tipo],
    ["situacao", e.situacao],
    ["pagina", e.pagina > 0 ? String(e.pagina + 1) : null],
    ["adicionar", e.adicionar],
    ["unidade", e.unidadeId],
    ["documento", e.documento],
    ["processo", e.processo],
  ]);
}

// ---------------------------------------------------------------------------
// A ficha: /predios/<id>
// ---------------------------------------------------------------------------

export const ABAS_DA_FICHA = [
  "geral",
  "documentos",
  "processos",
  "exigencias",
  "vistorias",
  "equipamentos",
  "locais",
] as const;
export type AbaDaFicha = (typeof ABAS_DA_FICHA)[number];

/**
 * As chaves que a ficha escreve no endereço. Nenhuma pode ser chave do leitor
 * de Equipamentos (`CHAVES_DA_LISTA` de lá): a aba Equipamentos lê o mesmo
 * endereço.
 */
export const CHAVES_DA_FICHA = [
  "ver",
  "tipo-doc",
  "estado",
  "pag",
  "documento",
  "processo",
  "andares",
] as const;

export type EstadoDaFicha = {
  /** `?ver=`. Sem nada é a Visão geral. */
  aba: AbaDaFicha;
  /** `?tipo-doc=`. Só na aba Documentos. */
  tipo: TipoDeDocumento | null;
  /** `?estado=`. Na aba Documentos, qualquer uma; na de Processos, só "todos". */
  situacao: SituacaoNoFiltro | null;
  /** `?pag=`. Das abas Documentos e Processos. Começa em 0; no endereço, em 1. */
  pagina: number;
  /** O documento aberto na janela. */
  documento: string | null;
  /** O processo aberto na janela. */
  processo: string | null;
  /** A janela "Criar vários andares". Só na aba Andares e locais. */
  andares: boolean;
};

export const FICHA_SEM_FILTRO: EstadoDaFicha = {
  aba: "geral",
  tipo: null,
  situacao: null,
  pagina: 0,
  documento: null,
  processo: null,
  andares: false,
};

/**
 * Como `fecharLista`. Só uma janela: documento, depois processo, depois
 * andares. Na aba Equipamentos a ficha não abre janela nenhuma: ali a janela é
 * a do equipamento (`item`), que é do leitor de Equipamentos.
 */
function fecharFicha(e: EstadoDaFicha): EstadoDaFicha {
  const aba = ABAS_DA_FICHA.find((a) => a === e.aba) ?? "geral";
  const situacao = lerSituacao(e.situacao);
  const comJanela = aba !== "equipamentos";
  const documento = comJanela ? id(e.documento) : null;
  const processo = comJanela && !documento ? id(e.processo) : null;
  const comFiltro = aba === "documentos" || aba === "processos";
  return {
    aba,
    tipo: aba === "documentos" ? lerTipo(e.tipo) : null,
    situacao:
      aba === "documentos"
        ? situacao
        : aba === "processos" && situacao === "todos"
          ? "todos"
          : null,
    pagina: comFiltro ? fecharPagina(e.pagina) : 0,
    documento,
    processo,
    andares: aba === "locais" && !documento && !processo && e.andares === true,
  };
}

export function lerEstadoDaFicha(parametros: Parametros): EstadoDaFicha {
  return fecharFicha({
    aba: um(parametros.ver) as AbaDaFicha,
    tipo: um(parametros["tipo-doc"]) as TipoDeDocumento,
    situacao: um(parametros.estado) as SituacaoNoFiltro,
    pagina: lerPagina(um(parametros.pag)),
    documento: um(parametros.documento) ?? null,
    processo: um(parametros.processo) ?? null,
    andares: um(parametros.andares) === "1",
  });
}

/**
 * O endereço da ficha de um prédio. Id torto volta à lista: o endereço nunca
 * leva texto que não se conferiu.
 *
 * Na aba Equipamentos este endereço é a BASE da lista de Equipamentos:
 * `enderecoDaLista(estado, enderecoDaFicha(id, { aba: "equipamentos" }))`
 * junta os filtros dela depois de `?ver=equipamentos`.
 */
export function enderecoDaFicha(
  edificacaoId: string,
  estado: Partial<EstadoDaFicha> = {},
): string {
  const predio = id(edificacaoId);
  if (!predio) return "/predios";
  const e = fecharFicha({ ...FICHA_SEM_FILTRO, ...estado });
  return montar(`/predios/${predio}`, [
    ["ver", e.aba === "geral" ? null : e.aba],
    ["tipo-doc", e.tipo],
    ["estado", e.situacao],
    ["pag", e.pagina > 0 ? String(e.pagina + 1) : null],
    ["documento", e.documento],
    ["processo", e.processo],
    ["andares", e.andares ? "1" : null],
  ]);
}

// ---------------------------------------------------------------------------
// Os endereços antigos
// ---------------------------------------------------------------------------

/**
 * De onde vem o pedido antigo. Cada página antiga vira um desvio que diz qual
 * é e passa os parâmetros de busca como chegaram.
 *   estrutura      /empresa/estrutura              (?arquivados=1)
 *   nova           /empresa/estrutura/nova         (?unidade=<id>)
 *   edificacao     /empresa/estrutura/<id>
 *   andares        /empresa/estrutura/<id>/andares
 *   regularizacao  /regularizacao      (?edificacaoId=&tipo=&situacao=)
 */
export type EnderecoAntigoDePredios =
  | { de: "estrutura" }
  | { de: "nova" }
  | { de: "edificacao"; id: string }
  | { de: "andares"; id: string }
  | { de: "regularizacao" };

/**
 * Para onde vai um endereço antigo. Nada dele é copiado cru: tudo passa pelos
 * montadores de cima, e o que vier torto some.
 *
 * `/regularizacao` cai na aba Documentos, que era o que a página abria. O
 * `unidadeId` é descartado: a página de antes também não o lia, e a lista
 * nova não tem filtro de unidade.
 */
export function enderecoNovoDePredios(
  antigo: EnderecoAntigoDePredios,
  parametros: Parametros = {},
): string {
  switch (antigo.de) {
    case "estrutura":
      return enderecoDePredios({
        arquivados: um(parametros.arquivados) === "1",
      });
    case "nova":
      return enderecoDePredios({
        adicionar: "edificacao",
        unidadeId: um(parametros.unidade) ?? null,
      });
    case "edificacao":
      return enderecoDaFicha(antigo.id, { aba: "locais" });
    case "andares":
      return enderecoDaFicha(antigo.id, { aba: "locais", andares: true });
    case "regularizacao":
      return enderecoDePredios({
        aba: "documentos",
        edificacaoId: um(parametros.edificacaoId) ?? null,
        tipo: um(parametros.tipo) as TipoDeDocumento,
        situacao: um(parametros.situacao) as SituacaoNoFiltro,
      });
  }
}

/**
 * O estado da aba Equipamentos da ficha: o do endereço, com o prédio TRAVADO no
 * da ficha. O `predio` e o `unidade` que vierem no endereço são ignorados.
 *
 * Null: id torto. Não dá para seguir: a consulta ignora id torto no filtro e
 * traria os equipamentos de todos os prédios.
 */
export function estadoDaAbaEquipamentos(
  edificacaoId: string,
  parametros: Parametros,
): EstadoDaLista | null {
  if (!ehId(edificacaoId)) return null;
  return {
    ...lerEstadoDaLista(parametros),
    unidadeId: null,
    edificacaoId: edificacaoId.toLowerCase(),
  };
}
