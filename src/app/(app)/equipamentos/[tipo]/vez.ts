/**
 * Quem pede algo ao servidor para mexer nos marcados guarda a vez; qualquer
 * mexida depois disso a anula, e a resposta atrasada não pode gravar nada.
 */
export function criarVez() {
  let atual = 0;
  return {
    /** Pega a vez. O que volta diz se ela ainda é sua. */
    nova() {
      atual += 1;
      const minha = atual;
      return () => minha === atual;
    },
    anular() {
      atual += 1;
    },
  };
}
