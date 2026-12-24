import type { Data, Tipo } from "@/modulos/equipamentos/regras";
import type { Ator, Recurso } from "@/modulos/organizacoes/pode";
import { pode } from "@/modulos/organizacoes/pode";

// "Comece por aqui": de tudo o que há para fazer, a primeira coisa que a pessoa
// pode resolver. Sem banco.

export type TipoDePainel = "cuida" | "faz" | "sem_cargo";

const DE_QUEM_CUIDA = [
  "equipamentos.editar",
  "nao_conformidades.tratar",
  "rondas.aceitar_justificativa",
  "rondas.distribuir",
  "rondas.planejar",
] as const;

/**
 * Qual painel a pessoa vê, pela permissão e não pelo nome do cargo. Quem só
 * consulta vê o de quem cuida, sem os botões de agir.
 */
export function tipoDePainel(ator: Ator, recurso?: Recurso): TipoDePainel {
  if (ator.concessoes.length === 0) return "sem_cargo";
  if (DE_QUEM_CUIDA.some((p) => pode(ator, p, recurso))) return "cuida";
  return pode(ator, "rondas.inspecionar", recurso) ? "faz" : "cuida";
}

export type Contado = {
  total: number;
  /** Quando é um só, para o botão levar direto a ele. */
  unico: { id: string; codigo: string; titulo?: string } | null;
};

export type MinhaRonda = {
  rondaId: string;
  tipo: Tipo;
  unidade: string;
  edificacoes: string[];
  pavimentos: string[];
  faltam: number;
  fazerAte: Data;
  /** Já há algo resolvido na ronda: "Continuar", não "Começar". */
  comecou: boolean;
};

export type Situacoes = {
  podeEditar: boolean;
  podeTratar: boolean;
  rondaFechando: {
    rondaId: string;
    tipo: Tipo;
    faltam: number;
    /** 0: fecha hoje; 1: amanhã. */
    dias: number;
    possoInspecionar: boolean;
  } | null;
  graveSemResponsavel: Contado;
  minhasForaDoPrazo: Contado;
  justificativas: { total: number; rondaId: string | null };
  vencidos: Contado;
  outrasForaDoPrazo: Contado;
  minhasRondas: MinhaRonda[];
  minhasNoPrazo: Contado & { ate: Data | null };
  livre: {
    rondaId: string;
    tipo: Tipo;
    pavimento: string;
    faltam: number;
  } | null;
  vencendo: Contado & {
    primeiro: { id: string; codigo: string; venceEm: Data } | null;
  };
  semData: Contado;
};

export type ComecePorAqui =
  | ({ situacao: "ronda_fechando" } & NonNullable<Situacoes["rondaFechando"]>)
  | ({ situacao: "grave_sem_responsavel" } & Contado)
  | ({ situacao: "minhas_fora_do_prazo" } & Contado)
  | ({ situacao: "justificativas" } & Situacoes["justificativas"])
  | ({ situacao: "vencidos" } & Contado)
  | ({ situacao: "outras_fora_do_prazo" } & Contado)
  | { situacao: "meus_pavimentos"; faltam: number; rondas: MinhaRonda[] }
  | ({ situacao: "minhas_no_prazo" } & Situacoes["minhasNoPrazo"])
  | ({ situacao: "pavimentos_livres" } & NonNullable<Situacoes["livre"]>)
  | ({ situacao: "vencendo" } & Situacoes["vencendo"])
  | ({ situacao: "sem_data" } & Contado);

export function comecePorAqui(s: Situacoes): ComecePorAqui | null {
  if (s.rondaFechando) {
    return { situacao: "ronda_fechando", ...s.rondaFechando };
  }
  if (s.podeTratar && s.graveSemResponsavel.total > 0) {
    return { situacao: "grave_sem_responsavel", ...s.graveSemResponsavel };
  }
  if (s.minhasForaDoPrazo.total > 0) {
    return { situacao: "minhas_fora_do_prazo", ...s.minhasForaDoPrazo };
  }
  if (s.justificativas.total > 0) {
    return { situacao: "justificativas", ...s.justificativas };
  }
  if (s.podeEditar && s.vencidos.total > 0) {
    return { situacao: "vencidos", ...s.vencidos };
  }
  if (s.podeTratar && s.outrasForaDoPrazo.total > 0) {
    return { situacao: "outras_fora_do_prazo", ...s.outrasForaDoPrazo };
  }
  if (s.minhasRondas.length > 0) {
    return {
      situacao: "meus_pavimentos",
      faltam: s.minhasRondas.reduce((soma, r) => soma + r.faltam, 0),
      rondas: s.minhasRondas,
    };
  }
  if (s.minhasNoPrazo.total > 0) {
    return { situacao: "minhas_no_prazo", ...s.minhasNoPrazo };
  }
  if (s.livre) return { situacao: "pavimentos_livres", ...s.livre };
  if (s.podeEditar && s.vencendo.total > 0) {
    return { situacao: "vencendo", ...s.vencendo };
  }
  if (s.podeEditar && s.semData.total > 0) {
    return { situacao: "sem_data", ...s.semData };
  }
  return null;
}

export type NcsMinhas = {
  total: number;
  foraDoPrazo: number;
  /** O prazo mais perto entre as que ainda estão no prazo. */
  ate: Data | null;
};

/**
 * "É seu" tira só o que JÁ está no cartão do alto. `rondas` vem na ordem de
 * `fazerAte`: o cartão dos pavimentos mostra a primeira.
 */
export function semRepetir(
  comece: ComecePorAqui | null,
  rondas: MinhaRonda[],
  ncs: NcsMinhas,
) {
  const noAlto =
    comece?.situacao === "meus_pavimentos"
      ? comece.rondas[0]?.rondaId
      : comece?.situacao === "ronda_fechando"
        ? comece.rondaId
        : undefined;
  // Fora do prazo no cartão: sobram as que estão no prazo. No prazo no
  // cartão: ele só vem quando não há atrasada, e já conta todas.
  const resta =
    comece?.situacao === "minhas_fora_do_prazo"
      ? { ...ncs, total: ncs.total - ncs.foraDoPrazo, foraDoPrazo: 0 }
      : comece?.situacao === "minhas_no_prazo"
        ? { ...ncs, total: 0 }
        : ncs;
  return {
    rondas: rondas.filter((r) => r.rondaId !== noAlto),
    ncs: resta.total > 0 ? resta : null,
  };
}
