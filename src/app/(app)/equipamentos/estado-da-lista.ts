// As contas da lista única de equipamentos, fora da tela para poderem ser
// testadas. O que mora no endereço é lido por `lerEstadoDaLista`, no módulo.

import type { Filtros, PrazoNaTela } from "@/modulos/equipamentos/consulta";
import type { EstadoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import type {
  ColunaDeOrdem,
  Data,
  GrupoDePrazo,
  OrdemDaLista,
  SituacaoDePrazo,
} from "@/modulos/equipamentos/regras";

/** As abas, na ordem da tela. Quem não tem prazo nenhum fica só em "Todos". */
export const ABAS: readonly (readonly [
  Exclude<GrupoDePrazo, "sem_prazo"> | "todos",
  string,
])[] = [
  ["todos", "Todos"],
  ["vencido", "Vencidos"],
  ["breve", "A vencer"],
  ["em_dia", "Em dia"],
  ["sem_data", "Sem data"],
];

/** A palavra da etiqueta da linha; o tempo exato fica na dica e na ficha. */
export const NOME_DA_SITUACAO: Record<SituacaoDePrazo, string> = {
  vencido: "Vencido",
  breve: "A vencer",
  sem_data: "Sem data",
  em_dia: "Em dia",
};

/**
 * O estado que a tela usa. "sem_prazo" não tem aba: um endereço que o peça
 * abre "Todos", em vez de uma lista sem aba acesa.
 */
export function estadoDaTela(lido: EstadoDaLista): EstadoDaLista {
  return lido.aba === "sem_prazo" ? { ...lido, aba: null } : lido;
}

/** Os filtros do endereço, do jeito que a consulta pede. */
export function filtrosDoEstado(e: EstadoDaLista): Filtros {
  return {
    unidadeId: e.unidadeId ?? undefined,
    edificacaoId: e.edificacaoId ?? undefined,
    localId: e.localId ?? undefined,
    situacao: e.situacao ?? undefined,
    grupo: e.aba ?? undefined,
  };
}

/** Um clique sobe, outro desce, o terceiro volta à ordem padrão. */
export function proximaOrdem(
  atual: OrdemDaLista | null,
  coluna: ColunaDeOrdem,
): OrdemDaLista | null {
  if (atual?.por !== coluna) return { por: coluna, sentido: "asc" };
  return atual.sentido === "asc" ? { por: coluna, sentido: "desc" } : null;
}

/** O vencimento mais próximo entre os prazos com data. */
export function proximoPrazo(prazos: PrazoNaTela[]): PrazoNaTela | null {
  const comData = prazos.filter(
    (p): p is PrazoNaTela & { venceEm: Data } => p.venceEm !== null,
  );
  // "2026-12-23": a ordem do texto é a ordem do tempo.
  return comData.sort((a, b) => a.venceEm.localeCompare(b.venceEm))[0] ?? null;
}

export const contarEquipamentos = (n: number) =>
  n === 1 ? "1 equipamento" : `${n} equipamentos`;

/** Quantos filtros do endereço estão ligados, para o botão "Filtros (2)". */
export function filtrosLigados(e: EstadoDaLista): number {
  return (
    Number(e.tipo !== null) +
    Number(e.unidadeId !== null || e.edificacaoId !== null) +
    Number(e.localId !== null) +
    Number(e.situacao !== null)
  );
}

/** O filtro de lugar num valor só: unidade ("u:id") ou prédio ("p:id"). */
export const lugarDe = (
  e: Pick<EstadoDaLista, "unidadeId" | "edificacaoId">,
) =>
  e.edificacaoId
    ? `p:${e.edificacaoId}`
    : e.unidadeId
      ? `u:${e.unidadeId}`
      : "";

/** Trocar de lugar solta o local, que era do prédio de antes. */
export const lerLugar = (
  valor: string,
): Pick<EstadoDaLista, "unidadeId" | "edificacaoId" | "localId"> => ({
  unidadeId: valor.startsWith("u:") ? valor.slice(2) : null,
  edificacaoId: valor.startsWith("p:") ? valor.slice(2) : null,
  localId: null,
});
