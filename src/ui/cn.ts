/** Junta nomes de classe, ignorando o que for falso. */
export function cn(...partes: (string | false | null | undefined)[]): string {
  return partes.filter(Boolean).join(" ");
}
