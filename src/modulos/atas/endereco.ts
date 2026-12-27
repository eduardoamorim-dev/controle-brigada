import type { SituacaoDaAta } from "./regras";

// O estado da lista (`/atas`) e a versão lida na página da ata (`/atas/<id>`)
// moram no endereço. Sem banco e sem `server-only`: a tela usa as mesmas
// funções para ler e para montar links.
//
// Tudo o que se lê vem do navegador: o que não for de uma lista fechada ou um
// número inteiro é ignorado, sem erro. Nada daqui decide quem vê o quê: a
// consulta corta pelo alcance da pessoa.

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

export const SITUACOES_NO_ENDERECO = [
  "rascunho",
  "publicada",
  "cancelada",
] as const satisfies readonly SituacaoDaAta[];
export type SituacaoNoEndereco = (typeof SITUACOES_NO_ENDERECO)[number];

export type EstadoDeAtas = {
  /** Null: todas as situações. */
  situacao: SituacaoNoEndereco | null;
  /** Só as atas em que a pessoa está na lista. */
  meus: boolean;
  /** Começa em 0. */
  pagina: number;
};

export const ATAS_SEM_FILTRO: EstadoDeAtas = {
  situacao: null,
  meus: false,
  pagina: 0,
};

/** A última página que a consulta aceita. */
export const PAGINA_MAXIMA_DE_ATAS = 100_000;

/** Só algarismos: "1e3", "2.5" e "-1" não são número de página nem de versão. */
const inteiro = (valor: string | string[] | undefined) => {
  const lido = um(valor);
  return lido !== undefined && /^\d{1,9}$/.test(lido) ? Number(lido) : null;
};

/** Lê o endereço de `/atas`. */
export function lerEstadoDeAtas(parametros: Parametros): EstadoDeAtas {
  return {
    situacao:
      SITUACOES_NO_ENDERECO.find((s) => s === um(parametros.situacao)) ?? null,
    // Só o valor "1", que é o que o Início escreve.
    meus: um(parametros.meus) === "1",
    pagina: Math.min(inteiro(parametros.pagina) ?? 0, PAGINA_MAXIMA_DE_ATAS),
  };
}

/** O endereço de um estado da lista, só com o que foge do padrão. */
export function enderecoDeAtas(estado: Partial<EstadoDeAtas> = {}): string {
  const e = { ...ATAS_SEM_FILTRO, ...estado };
  const busca = new URLSearchParams();
  if (SITUACOES_NO_ENDERECO.some((s) => s === e.situacao))
    busca.set("situacao", String(e.situacao));
  if (e.meus === true) busca.set("meus", "1");
  if (Number.isInteger(e.pagina) && e.pagina > 0)
    busca.set("pagina", String(Math.min(e.pagina, PAGINA_MAXIMA_DE_ATAS)));
  const texto = busca.toString();
  return texto ? `/atas?${texto}` : "/atas";
}

/**
 * A versão pedida em `/atas/<id>?versao=N`: inteiro de 1 em diante, ou null.
 * Se ela é mesmo uma versão ANTERIOR, quem confere é a página, que tem a ata.
 */
export function lerVersaoDaAta(parametros: Parametros): number | null {
  const n = inteiro(parametros.versao);
  return n !== null && n >= 1 ? n : null;
}

/** O endereço da página de uma ata, na versão atual ou numa anterior. */
export function enderecoDaAta(id: string, versao?: number | null): string {
  const base = `/atas/${encodeURIComponent(id)}`;
  return versao && Number.isInteger(versao) && versao >= 1
    ? `${base}?versao=${versao}`
    : base;
}
