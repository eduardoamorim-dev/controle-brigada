import type { AbaDeRondas } from "@/modulos/rondas/endereco";

// Os nomes das três abas de Rondas, num arquivo sem "use client": a faixa (do
// navegador) e as abas (do servidor) leem daqui.

export const NOME_DA_ABA: Record<AbaDeRondas, string> = {
  rondas: "Rondas",
  programacao: "Programação",
  checklists: "Checklists",
};

/**
 * O título da página `/rondas`. Com mais de uma aba é "Rondas", e a faixa diz
 * em qual se está. Com uma aba só a faixa não aparece: o título é o nome dela,
 * senão quem só vê a Programação leria "Rondas" e nada diria onde está.
 */
export const tituloDeRondas = (abas: AbaDeRondas[]) =>
  abas.length === 1 ? NOME_DA_ABA[abas[0]] : "Rondas";
