import { useRef } from "react";

/**
 * Trava contra envio em dobro. O botão desabilitado só vale depois que a tela
 * redesenha: dois cliques no mesmo instante passam, e a segunda resposta cobre
 * a primeira.
 */
export function useUmPorVez() {
  const ocupado = useRef(false);
  return <A extends unknown[], R>(fazer: (...dados: A) => Promise<R>) =>
    async (...dados: A): Promise<R | undefined> => {
      if (ocupado.current) return;
      ocupado.current = true;
      try {
        return await fazer(...dados);
      } finally {
        ocupado.current = false;
      }
    };
}
