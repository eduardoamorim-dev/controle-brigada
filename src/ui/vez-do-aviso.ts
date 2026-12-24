export type Vez = { mensagem?: string; resposta?: unknown; vez: number };

/**
 * Um número novo a cada mensagem que chega, ou a cada resposta com a mesma. Ele
 * vira a `key` do aviso: o leitor de tela só anuncia um nó novo, e não o mesmo
 * nó com o mesmo texto. Devolve o próprio `antes` quando nada mudou.
 */
export function proximaVez(
  antes: Vez,
  mensagem: string | undefined,
  resposta: unknown,
): Vez {
  return antes.mensagem === mensagem && antes.resposta === resposta
    ? antes
    : { mensagem, resposta, vez: antes.vez + 1 };
}
