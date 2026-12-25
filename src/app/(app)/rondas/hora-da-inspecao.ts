// Quando uma inspeção foi feita, para mostrar. A feita com sinal tem uma hora
// só, a da chegada ao servidor. A feita sem sinal chega depois: mostra-se a
// hora em que a pessoa concluiu (quando o servidor a aceitou), com a marca
// "sem sinal" e a hora em que chegou. Sem hora aceita, fica a da chegada, com
// a marca. A frase é uma só, para as telas não divergirem.

type Data = Date | string;

export type HoraDaInspecao = {
  /** A hora da chegada ao servidor: existe sempre. */
  recebidaEm: Data;
  /** Veio da fila do aparelho (feita sem sinal). */
  daFila?: boolean | null;
  /** Quando a pessoa concluiu, se o servidor aceitou a hora do aparelho. */
  feitaEm?: Data | null;
};

const HORA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** Dia e hora, no fuso da operação. */
export const diaEHora = (data: Data) => HORA.format(new Date(data));

/**
 * `comum` escreve a hora da inspeção feita com sinal, do jeito que cada tela
 * já escrevia (só o dia, ou dia e hora). A feita sem sinal sempre leva dia e
 * hora: é a diferença entre as duas que interessa.
 */
export function quandoFoiFeita(
  i: HoraDaInspecao,
  comum: (data: Date) => string = diaEHora,
): string {
  if (!i.daFila) return comum(new Date(i.recebidaEm));
  const recebida = diaEHora(i.recebidaEm);
  if (!i.feitaEm) return `${recebida} · sem sinal`;
  const feita = diaEHora(i.feitaEm);
  // Feita e recebida no mesmo minuto: repetir a mesma hora não diz nada.
  if (feita === recebida) return `${feita} · sem sinal`;
  return `${feita} · sem sinal · recebida em ${recebida}`;
}
