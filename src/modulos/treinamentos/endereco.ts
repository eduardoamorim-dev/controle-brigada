import { ehId } from "@/modulos/comum/id";

// O estado de `/treinamentos` mora no endereço: a aba, os filtros e a página
// das turmas, a janela dos tipos e o lugar dos vencimentos. Sem banco e sem
// `server-only`: a tela usa as mesmas funções para ler e para montar links.
//
// Tudo vem do navegador: o que não for de uma lista fechada, ou não for um id,
// é ignorado, sem erro. Nada daqui decide quem vê o quê: as consultas cortam
// pelo alcance da pessoa.

export const SITUACOES_DO_TREINAMENTO = [
  "aberto",
  "fechado",
  "cancelado",
] as const;
export type SituacaoDoTreinamento = (typeof SITUACOES_DO_TREINAMENTO)[number];

/** A última página que a consulta aceita. */
export const PAGINA_MAXIMA_DE_TREINAMENTOS = 100_000;

export type EstadoDeTreinamentos = {
  /** Null: a aba Turmas. */
  aba: "vencimentos" | null;
  /** Os cinco que seguem são das Turmas. */
  tipo: string | null;
  situacao: SituacaoDoTreinamento | null;
  /** Só os em que a pessoa está na lista ou é instrutora. */
  meus: boolean;
  /** Começa em 0, também no endereço (como a tela sempre escreveu). */
  pagina: number;
  /** A janela "Tipos de treinamento". */
  tipos: boolean;
  /** Dos Vencimentos: "u:<id>" (unidade) ou "e:<id>" (prédio). */
  lugar: string | null;
};

export const TREINAMENTOS_NO_COMECO: EstadoDeTreinamentos = {
  aba: null,
  tipo: null,
  situacao: null,
  meus: false,
  pagina: 0,
  tipos: false,
  lugar: null,
};

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

function lugarValido(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const [qual, id, ...resto] = valor.split(":");
  const vale = (qual === "u" || qual === "e") && ehId(id) && resto.length === 0;
  return vale ? `${qual}:${id.toLowerCase()}` : null;
}

/**
 * Deixa o estado coerente, na leitura e na escrita: cada chave só existe na
 * aba em que vale.
 */
function fechar(e: EstadoDeTreinamentos): EstadoDeTreinamentos {
  if (e.aba === "vencimentos") {
    return {
      ...TREINAMENTOS_NO_COMECO,
      aba: "vencimentos",
      lugar: lugarValido(e.lugar),
    };
  }
  return {
    aba: null,
    tipo: ehId(e.tipo) ? e.tipo.toLowerCase() : null,
    situacao: SITUACOES_DO_TREINAMENTO.find((s) => s === e.situacao) ?? null,
    meus: e.meus === true,
    pagina:
      Number.isInteger(e.pagina) && e.pagina > 0
        ? Math.min(e.pagina, PAGINA_MAXIMA_DE_TREINAMENTOS)
        : 0,
    tipos: e.tipos === true,
    lugar: null,
  };
}

export function lerEstadoDeTreinamentos(
  parametros: Parametros,
): EstadoDeTreinamentos {
  // Só algarismos: `Number` aceitaria "1e3" e "0x10".
  const escrita = um(parametros.pagina) ?? "";
  return fechar({
    aba: um(parametros.aba) as EstadoDeTreinamentos["aba"],
    tipo: um(parametros.tipo) ?? null,
    situacao: um(parametros.situacao) as SituacaoDoTreinamento,
    meus: um(parametros.meus) === "1",
    pagina: /^\d{1,9}$/.test(escrita) ? Number(escrita) : 0,
    tipos: um(parametros.tipos) === "1",
    lugar: um(parametros.lugar) ?? null,
  });
}

/**
 * O endereço de um estado, só com o que foge do padrão e sempre na mesma
 * ordem. Cada valor é escapado. Voltar a página a zero ao mudar de filtro é de
 * quem chama.
 */
export function enderecoDeTreinamentos(
  estado: Partial<EstadoDeTreinamentos> = {},
): string {
  const e = fechar({ ...TREINAMENTOS_NO_COMECO, ...estado });
  const pares: [string, string | null][] = [
    ["aba", e.aba],
    ["tipo", e.tipo],
    ["situacao", e.situacao],
    ["meus", e.meus ? "1" : null],
    ["pagina", e.pagina > 0 ? String(e.pagina) : null],
    ["tipos", e.tipos ? "1" : null],
    ["lugar", e.lugar],
  ];
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `/treinamentos?${busca}` : "/treinamentos";
}

// Os desvios dos endereços antigos.

/** De `/treinamentos/tipos`. */
export const enderecoNovoDosTipos = () =>
  enderecoDeTreinamentos({ tipos: true });

/** De `/treinamentos/vencimentos?lugar=X`. */
export const enderecoNovoDosVencimentos = (parametros: Parametros = {}) =>
  enderecoDeTreinamentos({
    aba: "vencimentos",
    lugar: um(parametros.lugar) ?? null,
  });
