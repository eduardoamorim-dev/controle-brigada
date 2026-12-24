import { useSyncExternalStore } from "react";

// O mesmo corte do `max-md:` do Tailwind.
const CELULAR = "(width < 48rem)";

function ouvir(avisar: () => void) {
  const consulta = window.matchMedia(CELULAR);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}

/**
 * True na tela de celular. Só para o que o CSS não resolve: o que muda de
 * lugar (para o "⋯" ou para a barra do pé). No servidor é sempre false.
 */
export function useEstreito(): boolean {
  return useSyncExternalStore(
    ouvir,
    () => window.matchMedia(CELULAR).matches,
    () => false,
  );
}
