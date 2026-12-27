import {
  ACOES,
  AREAS,
  type FiltrosDeAuditoria,
  PERIODOS,
} from "@/modulos/auditoria/catalogo";
import { ehId } from "@/modulos/comum/id";
import { ehData, hojeEmBrasilia } from "@/modulos/equipamentos/regras";

// O estado de `/configuracoes` mora no endereço: a aba e, na Auditoria, os
// filtros. A página do cargo tem endereço próprio. Sem banco e sem
// `server-only`: a tela usa as mesmas funções para ler e para montar links.
//
// Tudo vem do navegador: o que não for de uma lista fechada, um id ou uma data
// é ignorado, sem erro. Nada daqui decide quem vê o quê: a aba pedida ainda
// passa por `abasDeConfiguracoes`, e duas conferências dos filtros dependem de
// quem pede e ficam na página (a área é uma das visíveis; Pessoa pede
// `brigada.ver`). A busca não vai ao endereço, como hoje.

export const ABAS_DE_CONFIGURACOES = [
  "empresa",
  "cargos",
  "auditoria",
] as const;
export type AbaDeConfiguracoes = (typeof ABAS_DE_CONFIGURACOES)[number];

export type FiltrosNoEndereco = Pick<
  FiltrosDeAuditoria,
  "periodo" | "de" | "ate" | "pessoa" | "area" | "acao"
>;

export type EstadoDeConfiguracoes = {
  /** Sem `aba` no endereço é a aba Empresa. */
  aba: AbaDeConfiguracoes;
  /** Só na Auditoria; nas outras, vazio. Serve direto a `listarAuditoria`. */
  filtros: FiltrosNoEndereco;
};

export const CONFIGURACOES_NO_COMECO: EstadoDeConfiguracoes = {
  aba: "empresa",
  filtros: {},
};

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

/**
 * As regras que a tela da Auditoria sempre teve: o período de 30 dias é o
 * padrão e não se escreve, datas só com "datas" e em ordem, ação só com área.
 */
function fecharFiltros(f: FiltrosNoEndereco, hoje: string): FiltrosNoEndereco {
  const lidos: FiltrosNoEndereco = {};
  const periodo = PERIODOS.find((p) => p === f.periodo);
  if (periodo === "datas") {
    const data = (v?: string) => (v && ehData(v) ? v : undefined);
    const de = data(f.de);
    const ate = data(f.ate);
    if ((de || ate) && !(de && de > (ate ?? hoje))) {
      lidos.periodo = periodo;
      if (de) lidos.de = de;
      if (ate) lidos.ate = ate;
    }
  } else if (periodo && periodo !== "30") lidos.periodo = periodo;

  if (f.pessoa === "sistema") lidos.pessoa = f.pessoa;
  else if (ehId(f.pessoa)) lidos.pessoa = f.pessoa.toLowerCase();

  const area = Object.keys(AREAS).find((a) => a === f.area);
  if (area) {
    lidos.area = area;
    const acao = Object.values(ACOES).find(
      (a) => a.area === area && a.filtro === f.acao,
    )?.filtro;
    if (acao) lidos.acao = acao;
  }
  return lidos;
}

function fechar(e: EstadoDeConfiguracoes, hoje: string): EstadoDeConfiguracoes {
  const aba = ABAS_DE_CONFIGURACOES.find((a) => a === e.aba) ?? "empresa";
  return {
    aba,
    filtros: aba === "auditoria" ? fecharFiltros(e.filtros ?? {}, hoje) : {},
  };
}

export function lerEstadoDeConfiguracoes(
  parametros: Parametros,
  hoje: string = hojeEmBrasilia(),
): EstadoDeConfiguracoes {
  return fechar(
    {
      aba: um(parametros.aba) as AbaDeConfiguracoes,
      filtros: {
        periodo: um(parametros.periodo),
        de: um(parametros.de),
        ate: um(parametros.ate),
        pessoa: um(parametros.pessoa),
        area: um(parametros.area),
        acao: um(parametros.acao),
      },
    },
    hoje,
  );
}

const montar = (base: string, pares: [string, string | undefined][]) => {
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => Boolean(p[1])),
  ).toString();
  return busca ? `${base}?${busca}` : base;
};

/** O endereço de um estado, só com o que foge do padrão. */
export function enderecoDeConfiguracoes(
  estado: Partial<EstadoDeConfiguracoes> = {},
  hoje: string = hojeEmBrasilia(),
): string {
  const e = fechar({ ...CONFIGURACOES_NO_COMECO, ...estado }, hoje);
  const f = e.filtros;
  return montar("/configuracoes", [
    ["aba", e.aba === "empresa" ? undefined : e.aba],
    ["periodo", f.periodo],
    ["de", f.de],
    ["ate", f.ate],
    ["pessoa", f.pessoa],
    ["area", f.area],
    ["acao", f.acao],
  ]);
}

/** A página de cargo novo; `de` é o cargo que se duplica. */
export const enderecoDoNovoCargo = (de?: string | null) =>
  montar("/configuracoes/cargos/novo", [
    ["de", ehId(de) ? de.toLowerCase() : undefined],
  ]);

/** A página de um cargo. Id torto cai na lista de cargos. */
export const enderecoDoCargo = (cargoId: string) =>
  ehId(cargoId)
    ? `/configuracoes/cargos/${cargoId.toLowerCase()}`
    : enderecoDeConfiguracoes({ aba: "cargos" });

// Os desvios dos cinco endereços antigos.

/** De `/empresa/dados`. */
export const enderecoNovoDosDados = () => enderecoDeConfiguracoes();

/** De `/empresa/cargos`. */
export const enderecoNovoDosCargos = () =>
  enderecoDeConfiguracoes({ aba: "cargos" });

/** De `/empresa/cargos/novo?de=X`. */
export const enderecoNovoDoCargoNovo = (parametros: Parametros = {}) =>
  enderecoDoNovoCargo(um(parametros.de));

/** De `/empresa/cargos/<id>`. */
export const enderecoNovoDoCargo = (cargoId: string) =>
  enderecoDoCargo(cargoId);

/** De `/empresa/auditoria`, com os filtros. */
export const enderecoNovoDaAuditoria = (
  parametros: Parametros = {},
  hoje: string = hojeEmBrasilia(),
) =>
  enderecoDeConfiguracoes(
    lerEstadoDeConfiguracoes({ ...parametros, aba: "auditoria" }, hoje),
    hoje,
  );
