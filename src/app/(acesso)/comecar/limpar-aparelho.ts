// O que o Sair das telas de acesso tira do aparelho ANTES de encerrar a sessão.
// Vem antes de propósito: sem rede o encerramento falha, e a marca e o pacote
// têm de sair assim mesmo. A fila fica: estas telas não sabem de que conta ela
// é, inspeção feita não se perde calada, e só a dona dela consegue enviar.

import {
  apagarTodosOsPacotes,
  temGuarda,
} from "../../(app)/rondas/sem-sinal/guarda";
import { apagarMarca } from "../../(app)/rondas/sem-sinal/marca-do-aparelho";

/** Quanto se espera o aparelho apagar antes de seguir com o Sair. */
export const PRAZO_PARA_APAGAR = 3000;

/**
 * Devolve se o aparelho ficou limpo. `false`: ele não deixou apagar o pacote
 * (deu erro, ou não respondeu no prazo), e quem chama pergunta antes de sair.
 */
export async function limparAparelho(): Promise<boolean> {
  // A marca primeiro: é ela que deixa a página sem sessão abrir o pacote.
  apagarMarca();
  if (!temGuarda()) return true;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const apagou = await Promise.race([
    apagarTodosOsPacotes().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((pronto) => {
      relogio = setTimeout(() => pronto(false), PRAZO_PARA_APAGAR);
    }),
  ]);
  clearTimeout(relogio);
  return apagou;
}
