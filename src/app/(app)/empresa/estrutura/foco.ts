"use client";

import { useEffect } from "react";

/**
 * Arquivar, mover ou reativar tira da tela o botão que tinha o foco, e ele
 * cairia no corpo da página. Quando os dados mudam e isso acontece, o foco vai
 * para o título, que não dispara nada com um Enter a mais.
 */
export function useFocoSalvo(dados: unknown) {
  useEffect(() => {
    if (!dados) return;
    // Depois de a janela fechar e devolver o foco.
    const espera = setTimeout(() => {
      if (document.activeElement !== document.body) return;
      const titulo = [
        ...document.querySelectorAll<HTMLElement>("main h1"),
      ].find((h) => h.offsetParent);
      titulo?.setAttribute("tabindex", "-1");
      titulo?.focus();
    }, 300);
    return () => clearTimeout(espera);
  }, [dados]);
}
