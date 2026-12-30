"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Leva a pessoa a outro endereço, trocando a entrada de agora, já no
 * navegador. É a passagem de quem acabou de planejar "por pavimento": a
 * lista de rondas descobre qual é a ronda nova e segue para distribuí-la.
 *
 * Não é um `redirect()` do servidor de propósito. Com ele, o Next guardava o
 * redirecionamento junto da lista: ao voltar da ronda para a lista, a lista
 * era restaurada e, logo em seguida, o redirecionamento se repetia. A entrada
 * da lista virava a da ronda, e o "voltar" ficava na mesma tela.
 */
export function SeguirPara({ endereco }: { endereco: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(endereco);
  }, [router, endereco]);
  return null;
}
