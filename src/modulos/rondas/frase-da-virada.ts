// O que `rondas:virar-mes` escreve por empresa (e o que se lê ao reativar uma).
// Separado do roteiro, que encerra o processo, para ter teste.

export type Virada = {
  /** Rondas do mês corrente criadas e abertas. */
  criadas: number;
  /** Rondas de meses parados, criadas agora e já fechadas sem inspeção. */
  recuperadas: number;
  /** Rondas de meses passados que estavam abertas e foram fechadas. */
  fechadas: number;
};

/** Null: não houve nada, e a empresa não ganha linha. */
export function fraseDaVirada(v: Virada): string | null {
  if (!v.criadas && !v.recuperadas && !v.fechadas) return null;
  return [
    `rondas do mês abertas: ${v.criadas}`,
    `de meses parados, criadas já fechadas: ${v.recuperadas}`,
    `que estavam abertas, fechadas: ${v.fechadas}`,
  ].join("; ");
}
