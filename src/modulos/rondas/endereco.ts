import { ehId } from "@/modulos/comum/id";
import { TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import { FILTROS_DA_RONDA, type FiltroDaRonda } from "./regras";

// O estado das telas de Rondas mora no endereço. São dois endereços:
//
//   /rondas        a lista, com três abas (Rondas, Programação, Checklists)
//   /rondas/<id>   uma ronda, com o filtro "mostrar", o pavimento e a página
//
// Aqui ficam o leitor e o montador de cada um, e a tradução dos endereços
// antigos (`/rondas/programacao`, `/rondas/planejar`…) para os desvios. Sem
// banco e sem `server-only`: a tela usa para ler e para montar links.
//
// Tudo o que se lê vem do navegador: o que não for de uma lista fechada, um id
// ou um número é ignorado, sem erro. Nada daqui decide quem vê o quê: a aba
// pedida ainda passa por `abasDeRondas`, e cada consulta confere o alcance.

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

const id = (valor: string | string[] | undefined) => {
  const lido = um(valor);
  return ehId(lido) ? lido.toLowerCase() : null;
};

const montar = (base: string, pares: [string, string | null][]) => {
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `${base}?${busca}` : base;
};

// ------------------------------------------------------------ a lista

export const ABAS_DE_RONDAS = ["rondas", "programacao", "checklists"] as const;
export type AbaDeRondas = (typeof ABAS_DE_RONDAS)[number];

export type EstadoDeRondas = {
  /** Sem `aba` no endereço é a aba Rondas. */
  aba: AbaDeRondas;
  /** "AAAA-MM". Null: o mês corrente. Só na aba Rondas. */
  mes: string | null;
  /** Só na aba Rondas. A tela ainda confere se a unidade tem ronda no mês. */
  unidadeId: string | null;
  /** A janela "Planejar rondas". Nas abas Rondas e Programação. */
  planejar: boolean;
  /** A janela em modo "mudar": o id da programação. Só na aba Programação. */
  mudar: string | null;
  /**
   * De passagem: depois de planejar "por pavimento", a lista segue para
   * distribuir a primeira ronda nova desta unidade e destes tipos. Só na aba
   * Rondas, e nunca fica no endereço depois do desvio.
   */
  distribuir: { unidadeId: string; tipos: Tipo[] } | null;
};

export const RONDAS_SEM_FILTRO: EstadoDeRondas = {
  aba: "rondas",
  mes: null,
  unidadeId: null,
  planejar: false,
  mudar: null,
  distribuir: null,
};

/** "AAAA-MM", com mês de 01 a 12. */
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Fecha o que não combina, igual na leitura e na escrita. As abas Programação
 * e Checklists não têm filtro nem página hoje: mês e unidade só valem na aba
 * Rondas. Das janelas fica uma só: mudar vale mais que planejar.
 */
function fecharLista(e: EstadoDeRondas): EstadoDeRondas {
  const naRondas = e.aba === "rondas";
  const mudar =
    e.aba === "programacao" && ehId(e.mudar) ? e.mudar.toLowerCase() : null;
  const tipos = [
    ...new Set((e.distribuir?.tipos ?? []).filter((t) => TIPOS.includes(t))),
  ];
  return {
    aba: e.aba,
    mes:
      naRondas && typeof e.mes === "string" && MES.test(e.mes) ? e.mes : null,
    unidadeId: naRondas && ehId(e.unidadeId) ? e.unidadeId.toLowerCase() : null,
    mudar,
    planejar: !mudar && e.aba !== "checklists" && e.planejar === true,
    distribuir:
      naRondas && e.distribuir && ehId(e.distribuir.unidadeId) && tipos.length
        ? { unidadeId: e.distribuir.unidadeId.toLowerCase(), tipos }
        : null,
  };
}

/** Lê o endereço de `/rondas`. */
export function lerEstadoDeRondas(parametros: Parametros): EstadoDeRondas {
  const aba = ABAS_DE_RONDAS.find((a) => a === um(parametros.aba)) ?? "rondas";
  const unidadeDaPassagem = id(parametros.distribuir);
  return fecharLista({
    aba,
    mes: um(parametros.mes) ?? null,
    unidadeId: id(parametros.unidade),
    // Só o valor "1".
    planejar: um(parametros.planejar) === "1",
    mudar: id(parametros.mudar),
    distribuir: unidadeDaPassagem
      ? {
          unidadeId: unidadeDaPassagem,
          tipos: (um(parametros.tipos) ?? "")
            // Uma lista curta: mais que os tipos que existem é lixo.
            .split(",", TIPOS.length + 1)
            .flatMap((t) => TIPOS.find((tipo) => tipo === t) ?? []),
        }
      : null,
  });
}

/**
 * O endereço de um estado da lista, só com o que foge do padrão e sempre na
 * mesma ordem.
 */
export function enderecoDeRondas(estado: Partial<EstadoDeRondas> = {}): string {
  const e = fecharLista({ ...RONDAS_SEM_FILTRO, ...estado });
  return montar("/rondas", [
    ["aba", e.aba === "rondas" ? null : e.aba],
    ["mes", e.mes],
    ["unidade", e.unidadeId],
    ["planejar", e.planejar ? "1" : null],
    ["mudar", e.mudar],
    ["distribuir", e.distribuir?.unidadeId ?? null],
    ["tipos", e.distribuir?.tipos.join(",") ?? null],
  ]);
}

// ------------------------------------------------------------ uma ronda

export type EstadoDaRonda = {
  /** A aba da ronda. No endereço continua `mostrar`, como sempre foi. */
  mostrar: FiltroDaRonda;
  /**
   * "meus", "todos" ou o id de um pavimento. Null: não escolhido (a página
   * começa nos da pessoa e, se ela não tem nenhum, mostra todos).
   */
  pavimento: string | null;
  /**
   * Começa em 0, e no endereço TAMBÉM aparece a partir de 0: é como a ronda
   * sempre escreveu, e há link guardado (e pacote do modo sem sinal) assim.
   */
  pagina: number;
  /** A janela da inspeção feita. */
  inspecao: string | null;
  /** A janela "Distribuir a ronda". Com a inspeção junto, fica a inspeção. */
  distribuir: boolean;
  /**
   * De passagem: "ir para o próximo", vindo da inspeção. A página desvia e o
   * `ir` sai do endereço.
   */
  ir: "proximo" | null;
};

export const RONDA_SEM_FILTRO: EstadoDaRonda = {
  mostrar: "falta",
  pavimento: null,
  pagina: 0,
  inspecao: null,
  distribuir: false,
  ir: null,
};

const PAVIMENTOS_FIXOS = ["meus", "todos"];

function fecharRonda(e: EstadoDaRonda): EstadoDaRonda {
  const inspecao = ehId(e.inspecao) ? e.inspecao.toLowerCase() : null;
  return {
    mostrar: FILTROS_DA_RONDA.find((f) => f === e.mostrar) ?? "falta",
    pavimento:
      typeof e.pavimento === "string" && PAVIMENTOS_FIXOS.includes(e.pavimento)
        ? e.pavimento
        : ehId(e.pavimento)
          ? e.pavimento.toLowerCase()
          : null,
    // A mesma faixa que a consulta aceita.
    pagina:
      Number.isInteger(e.pagina) && e.pagina > 0
        ? Math.min(e.pagina, 100_000)
        : 0,
    inspecao,
    distribuir: !inspecao && e.distribuir === true,
    ir: e.ir === "proximo" ? "proximo" : null,
  };
}

/** Lê a busca do endereço de `/rondas/<id>`. */
export function lerEstadoDaRonda(parametros: Parametros): EstadoDaRonda {
  // Só algarismos: `Number` aceitaria "1e3" e "0x10".
  const escrita = um(parametros.pagina) ?? "";
  return fecharRonda({
    mostrar: um(parametros.mostrar) as FiltroDaRonda,
    pavimento: um(parametros.pavimento) ?? null,
    pagina: /^\d{1,9}$/.test(escrita) ? Number(escrita) : 0,
    inspecao: id(parametros.inspecao),
    // Só o valor "1".
    distribuir: um(parametros.distribuir) === "1",
    ir: um(parametros.ir) === "proximo" ? "proximo" : null,
  });
}

/**
 * O endereço de uma ronda. Id torto não vira pedaço de endereço: volta a
 * lista.
 */
export function enderecoDaRonda(
  rondaId: string,
  estado: Partial<EstadoDaRonda> = {},
): string {
  if (!ehId(rondaId)) return "/rondas";
  const e = fecharRonda({ ...RONDA_SEM_FILTRO, ...estado });
  return montar(`/rondas/${rondaId.toLowerCase()}`, [
    ["mostrar", e.mostrar === "falta" ? null : e.mostrar],
    ["pavimento", e.pavimento],
    ["pagina", e.pagina > 0 ? String(e.pagina) : null],
    ["inspecao", e.inspecao],
    ["distribuir", e.distribuir ? "1" : null],
    ["ir", e.ir],
  ]);
}

// ------------------------------------------------- os endereços antigos

/** Cada endereço que deixa de ser página e vira desvio. */
export type EnderecoAntigoDeRondas =
  /** `/rondas/programacao` */
  | { de: "programacao" }
  /** `/rondas/checklists` (a página de um checklist, com o tipo, não muda) */
  | { de: "checklists" }
  /** `/rondas/planejar` */
  | { de: "planejar" }
  /** `/rondas/programacao/<id>` */
  | { de: "mudar"; id: string }
  /** `/rondas/<ronda>/distribuir` */
  | { de: "distribuir"; rondaId: string }
  /**
   * `/rondas/<ronda>/inspecoes/<inspecao>`. O endereço `/rondas/inspecoes/<id>`
   * não diz de que ronda é: a página procura a ronda e chama com ela.
   */
  | { de: "inspecao"; rondaId: string; inspecaoId: string };

/**
 * O endereço novo de um antigo. Passa pelo montador: nada do endereço antigo é
 * copiado cru. Os antigos da lista não tinham filtro; os da ronda guardam o
 * filtro, o pavimento e a página que vierem na busca. O que vier torto cai na
 * lista ou na ronda sem janela.
 */
export function enderecoNovoDeRondas(
  antigo: EnderecoAntigoDeRondas,
  parametros: Parametros = {},
): string {
  switch (antigo.de) {
    case "programacao":
      return enderecoDeRondas({ aba: "programacao" });
    case "checklists":
      return enderecoDeRondas({ aba: "checklists" });
    case "planejar":
      return enderecoDeRondas({ aba: "programacao", planejar: true });
    case "mudar":
      return enderecoDeRondas({ aba: "programacao", mudar: antigo.id });
    case "distribuir":
    case "inspecao": {
      const { mostrar, pavimento, pagina } = lerEstadoDaRonda(parametros);
      return enderecoDaRonda(antigo.rondaId, {
        mostrar,
        pavimento,
        pagina,
        ...(antigo.de === "distribuir"
          ? { distribuir: true }
          : { inspecao: antigo.inspecaoId }),
      });
    }
  }
}
