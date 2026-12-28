// Sabe se algum campo em que a pessoa tocou está diferente de como estava.
// Não depende de evento de `change`: a lista do Radix não dispara nenhum.

import { type SyntheticEvent, useEffect, useRef } from "react";

const CAMPOS =
  "input:not([type=hidden]), textarea, select, [role=combobox], [role=checkbox], [role=radio], [role=switch], [aria-pressed]";

function valorDe(e: Element): string {
  if (e.matches("[role=combobox]")) return e.textContent ?? "";
  const marcado =
    e.getAttribute("aria-checked") ?? e.getAttribute("aria-pressed");
  if (marcado !== null) return marcado;
  const campo = e as HTMLInputElement;
  return campo.type === "checkbox" || campo.type === "radio"
    ? String(campo.checked)
    : campo.value;
}

export function useCamposMexidos(aberto: boolean) {
  const antes = useRef(new Map<Element, string>());
  // Janela reaberta começa limpa.
  useEffect(() => {
    if (aberto) antes.current.clear();
  }, [aberto]);

  return {
    anotar(e: SyntheticEvent) {
      const alvo = e.target as Element;
      // Pelo rótulo, anota o campo dele antes de o toque o mudar.
      const campo = alvo.closest?.(CAMPOS) ?? alvo.closest?.("label")?.control;
      if (campo && !antes.current.has(campo)) {
        antes.current.set(campo, valorDe(campo));
      }
    },
    /** O campo que saiu da tela (salvo, trocado de passo) não conta. */
    mudou: () =>
      [...antes.current].some(
        ([campo, valor]) => campo.isConnected && valorDe(campo) !== valor,
      ),
  };
}
