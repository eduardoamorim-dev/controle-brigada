// O que a fila faz com cada recusa do servidor. Fica fora da tela para ter
// teste: uma recusa que só PAUSA não pode marcar a inspeção como recusada,
// porque marcada ela não volta a ser enviada.

import type { RecusaDaFila } from "@/modulos/rondas/pacote";

export type Destino = "sessao" | "outra" | "suspensa" | "marcar";

export function destinoDaRecusa(recusa: RecusaDaFila): Destino {
  if (recusa === "sessao_vencida") return "sessao";
  if (recusa === "outra_conta") return "outra";
  if (recusa === "empresa_suspensa") return "suspensa";
  return "marcar";
}

/**
 * A frase da fila parada por empresa suspensa. A data é a do que vence
 * primeiro entre o que ainda tem respostas guardadas.
 */
export function fraseDaSuspensa(
  itens: readonly { filaAte: string }[],
  quando: (iso: string) => string,
): string {
  const primeiro = itens
    .map((i) => i.filaAte)
    .filter((iso) => !Number.isNaN(Date.parse(iso)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const ate = primeiro
    ? ` O que está guardado aqui vale até ${quando(primeiro)}.`
    : "";
  return `A empresa está suspensa.${ate} Recarregue a página para tentar de novo.`;
}
