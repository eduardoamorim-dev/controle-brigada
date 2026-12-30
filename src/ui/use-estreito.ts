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

/**
 * Para o que tem uma forma no celular e outra no computador, como a lista que
 * é cartões num e tabela no outro. O servidor não sabe a largura: enquanto ela
 * não se sabe (no HTML do servidor e até a página responder), `celular` e
 * `mesa` são os dois verdadeiros, a tela desenha as duas formas e o CSS esconde
 * uma (`soNoCelular`, `soNaMesa`). Depois sobra só uma, sem classe: nada se
 * repete na página carregada. Desenhe cada forma no seu próprio lugar
 * (`{celular && …}{mesa && …}`), para a que fica não ser refeita.
 */
export function useDuasFormas() {
  const estreito = useSyncExternalStore<boolean | null>(
    ouvir,
    () => window.matchMedia(CELULAR).matches,
    () => null,
  );
  const naoSabe = estreito === null;
  return {
    celular: estreito !== false,
    mesa: estreito !== true,
    naoSabe,
    soNoCelular: naoSabe ? "md:hidden" : undefined,
    soNaMesa: naoSabe ? "max-md:hidden" : undefined,
  };
}
