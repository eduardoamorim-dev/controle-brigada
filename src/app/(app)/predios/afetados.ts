import { plural } from "./arvore";

const conjuncao = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** Até cinco nomes: "A, B, C, D, E e mais 7". */
export function listaDeNomes(nomes: string[]): string {
  const resto = nomes.length - 5;
  return conjuncao.format(
    resto > 0 ? [...nomes.slice(0, 5), `mais ${resto}`] : nomes,
  );
}

/** Para quem não pode ver a equipe: "2 pessoas perdem acesso e 1 ganha." */
export function quantidades(perdem: number, ganham: number): string {
  const frase = (n: number, um: string, varios: string) =>
    `${plural(n, "pessoa", "pessoas")} ${n === 1 ? um : varios} acesso`;
  if (!perdem) return `${frase(ganham, "ganha", "ganham")}.`;
  const primeira = frase(perdem, "perde", "perdem");
  if (!ganham) return `${primeira}.`;
  return `${primeira} e ${ganham} ${ganham === 1 ? "ganha" : "ganham"}.`;
}
