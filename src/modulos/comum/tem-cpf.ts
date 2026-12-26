/**
 * Há um CPF no texto? Para o que não pode guardar CPF: a trilha da plataforma,
 * que a aplicação não apaga, e os nomes do cadastro de anunciantes (a razão
 * social de um MEI costuma trazer o CPF do dono). Pelo formato, sem conferir
 * os dígitos: 11 dígitos, soltos ou com a pontuação de CPF (ou espaços). Os
 * caracteres que não se veem saem antes.
 *
 * Não serve para telefone: celular com DDD também tem 11 dígitos.
 */
export function temCpf(texto: string): boolean {
  const limpo = texto.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return /(?<!\d)\d{3}[\s.\p{Pd}]{0,3}\d{3}[\s.\p{Pd}]{0,3}\d{3}[\s.\p{Pd}/]{0,3}\d{2}(?!\d)/u.test(
    limpo,
  );
}
