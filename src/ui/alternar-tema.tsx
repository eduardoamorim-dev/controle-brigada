"use client";

import { Moon, Sun } from "lucide-react";
import { cn } from "./cn";

function alternar() {
  const raiz = document.documentElement;
  const novo = raiz.getAttribute("data-theme") === "dark" ? "light" : "dark";
  raiz.setAttribute("data-theme", novo);
  // Um ano. O script em layout.tsx lê este cookie antes da primeira pintura.
  // biome-ignore lint/suspicious/noDocumentCookie: preferência de tema, sem dado sensível
  document.cookie = `tema=${novo}; path=/; max-age=31536000; SameSite=Lax`;
}

/**
 * Troca entre claro e escuro. Os dois ícones ficam no HTML e o CSS mostra
 * o certo para o tema atual, então o servidor não precisa saber o tema.
 */
export function AlternarTema({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={alternar}
      aria-label="Alternar entre tema claro e escuro"
      title="Alternar tema"
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-controle text-texto-suave",
        "transition-colors duration-150 hover:bg-fundo-recuo hover:text-texto",
        className,
      )}
    >
      <Moon className="size-[18px] dark:hidden" aria-hidden="true" />
      <Sun className="hidden size-[18px] dark:block" aria-hidden="true" />
    </button>
  );
}
