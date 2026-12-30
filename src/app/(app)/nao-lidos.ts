/**
 * "1 não lido", "3 não lidos": o que o leitor de tela diz junto do Mural (no
 * menu, na barra de baixo e no "Mais"). Um lugar só, para o singular não ser
 * esquecido em nenhum dos três.
 */
export function naoLidos(quantos: number) {
  return quantos === 1 ? "1 não lido" : `${quantos} não lidos`;
}
