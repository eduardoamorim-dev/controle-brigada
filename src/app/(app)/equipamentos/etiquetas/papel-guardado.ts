/**
 * O nome do cookie com o papel que o aparelho lembra. Fica num arquivo sem
 * "use client" porque a página (servidor) e a tela (navegador) o usam: de um
 * arquivo do navegador, o servidor receberia uma referência, e não o texto.
 */
export const COOKIE_DO_PAPEL = "papel";
