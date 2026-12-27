import "server-only";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { podeLerChecklist } from "./consulta";
import { ABAS_DE_RONDAS, type AbaDeRondas } from "./endereco";

// Quais abas de `/rondas` a pessoa vê. Uma função só, para a página, os desvios
// dos endereços antigos e o menu: três cópias da regra acabariam diferentes.
//
// As regras são as de cada página de antes, sem mudar quem vê o quê:
//   Rondas       /rondas              `rondas.ver`
//   Programação  /rondas/programacao  `rondas.ver` ou `rondas.planejar`
//   Checklists   /rondas/checklists   `podeLerChecklist`
// Em qualquer lugar: quem tem a permissão num prédio só abre a página e vê o
// que é dele; o corte por lugar é das consultas.

const VE: Record<AbaDeRondas, (ator: Ator) => boolean> = {
  rondas: (ator) => pode(ator, "rondas.ver"),
  programacao: (ator) =>
    pode(ator, "rondas.ver") || pode(ator, "rondas.planejar"),
  checklists: podeLerChecklist,
};

export type AbasDeRondas = {
  /** As que a pessoa vê, na ordem da tela. Vazia: não abre `/rondas`. */
  abas: AbaDeRondas[];
  /** A primeira que pode. Null: nenhuma. */
  primeira: AbaDeRondas | null;
  /**
   * A aba a mostrar para a que foi pedida no endereço: a pedida, se a pessoa a
   * vê; senão a primeira que pode. Null: nenhuma, a página recusa.
   */
  mostrar: (pedida: AbaDeRondas) => AbaDeRondas | null;
};

export function abasDeRondas(ator: Ator): AbasDeRondas {
  const abas = ABAS_DE_RONDAS.filter((aba) => VE[aba](ator));
  const primeira = abas[0] ?? null;
  return {
    abas,
    primeira,
    mostrar: (pedida) => (abas.includes(pedida) ? pedida : primeira),
  };
}
