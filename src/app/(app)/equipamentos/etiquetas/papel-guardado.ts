import { type NomeDoPapel, PAPEIS } from "./folha";

/**
 * O nome do cookie com o papel que o aparelho lembra. Fica num arquivo sem
 * "use client" porque a página (servidor) e a tela (navegador) o usam: de um
 * arquivo do navegador, o servidor receberia uma referência, e não o texto.
 */
export const COOKIE_DO_PAPEL = "papel";

/**
 * O texto é um dos papéis da lista? Vale para o que vem do cookie (no
 * servidor) e do que está guardado no aparelho. `Object.hasOwn`, e não `in`:
 * `toString` e `constructor` existem em todo objeto e não são papel.
 */
export const ePapel = (v: string | null | undefined): v is NomeDoPapel =>
  !!v && Object.hasOwn(PAPEIS, v);
