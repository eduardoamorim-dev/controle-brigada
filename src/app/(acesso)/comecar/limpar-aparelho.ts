// O que o Sair das telas de acesso tira do aparelho ANTES de encerrar a sessão.
// Vem antes de propósito: sem rede o encerramento falha, e a marca e o pacote
// têm de sair assim mesmo. A fila fica.

import {
  apagarTodosOsPacotes,
  temGuarda,
} from "../../(app)/rondas/sem-sinal/guarda";
import { apagarMarca } from "../../(app)/rondas/sem-sinal/marca-do-aparelho";

/** Quanto se espera o aparelho apagar antes de seguir com o Sair. */
export const PRAZO_PARA_APAGAR = 3000;

export async function limparAparelho(): Promise<void> {
  // A marca primeiro: é ela que deixa a página sem sessão abrir o pacote.
  apagarMarca();
  if (!temGuarda()) return;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    apagarTodosOsPacotes().catch(() => {}),
    new Promise<void>((pronto) => {
      relogio = setTimeout(pronto, PRAZO_PARA_APAGAR);
    }),
  ]);
  clearTimeout(relogio);
}
