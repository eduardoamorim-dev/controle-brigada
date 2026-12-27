import { ehId } from "@/modulos/comum/id";

// O estado do Mural mora no endereço: a aba, a página, o aviso aberto na
// janela, o passo de editar e a janela de aviso novo. Sem banco e sem
// `server-only`: a tela usa as mesmas funções para ler e para montar links.
//
// Tudo vem do navegador: o que não for o valor esperado, ou não for um id, é
// ignorado, sem erro.

/** A última página que a consulta aceita. */
export const PAGINA_MAXIMA_DO_MURAL = 100_000;

export type EstadoDoMural = {
  /** A aba "Avisos que cuido". Null: "No mural". */
  aba: "cuido" | null;
  /** Começa em 0, também no endereço (como a tela sempre escreveu). */
  pagina: number;
  /** O aviso aberto na janela. */
  aviso: string | null;
  /** Só vale junto de `aviso`. */
  passo: "editar" | null;
  /** A janela "Novo aviso". Com `aviso`, fica o aviso. */
  novo: boolean;
};

export const MURAL_NO_COMECO: EstadoDoMural = {
  aba: null,
  pagina: 0,
  aviso: null,
  passo: null,
  novo: false,
};

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

/**
 * Deixa o estado coerente, na leitura e na escrita: quem monta o endereço pode
 * ter um estado que não veio do leitor.
 */
function fechar(e: EstadoDoMural): EstadoDoMural {
  const aviso = ehId(e.aviso) ? e.aviso.toLowerCase() : null;
  return {
    aba: e.aba === "cuido" ? "cuido" : null,
    pagina:
      Number.isInteger(e.pagina) && e.pagina > 0
        ? Math.min(e.pagina, PAGINA_MAXIMA_DO_MURAL)
        : 0,
    aviso,
    passo: aviso && e.passo === "editar" ? "editar" : null,
    novo: !aviso && e.novo === true,
  };
}

/** Só algarismos: `Number` aceitaria "1e3" e "0x10". */
const numeroDaPagina = (valor: string | string[] | undefined) => {
  const escrita = um(valor) ?? "";
  return /^\d{1,9}$/.test(escrita) ? Number(escrita) : 0;
};

export function lerEstadoDoMural(parametros: Parametros): EstadoDoMural {
  return fechar({
    aba: um(parametros.aba) as EstadoDoMural["aba"],
    pagina: numeroDaPagina(parametros.pagina),
    aviso: um(parametros.aviso) ?? null,
    passo: um(parametros.passo) as EstadoDoMural["passo"],
    novo: um(parametros.novo) === "1",
  });
}

/**
 * O endereço de um estado, só com o que foge do padrão e sempre na mesma
 * ordem. Cada valor é escapado. Voltar a página a zero ao mudar de aba é de
 * quem chama.
 */
export function enderecoDoMural(estado: Partial<EstadoDoMural> = {}): string {
  const e = fechar({ ...MURAL_NO_COMECO, ...estado });
  const pares: [string, string | null][] = [
    ["aba", e.aba],
    ["pagina", e.pagina > 0 ? String(e.pagina) : null],
    ["aviso", e.aviso],
    ["passo", e.passo],
    ["novo", e.novo ? "1" : null],
  ];
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `/mural?${busca}` : "/mural";
}

// Os desvios dos endereços antigos. Id torto cai na lista.

/** De `/mural/<id>`. */
export const enderecoNovoDoAviso = (avisoId: string) =>
  enderecoDoMural({ aviso: avisoId });

/** De `/mural/<id>/editar`. */
export const enderecoNovoDaEdicao = (avisoId: string) =>
  enderecoDoMural({ aviso: avisoId, passo: "editar" });

/** De `/mural/cuidar?pagina=N`. */
export const enderecoNovoDosCuidados = (parametros: Parametros = {}) =>
  enderecoDoMural({
    aba: "cuido",
    pagina: numeroDaPagina(parametros.pagina),
  });
