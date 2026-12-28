"use client";

import { Moon, Sun } from "lucide-react";
import { BotaoIcone } from "./botao-icone";

export function alternarTema() {
  const raiz = document.documentElement;
  const novo = raiz.getAttribute("data-theme") === "dark" ? "light" : "dark";
  raiz.setAttribute("data-theme", novo);
  // O Radix Themes lê o tema pela classe `dark`.
  raiz.classList.toggle("dark", novo === "dark");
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
    <BotaoIcone
      onClick={alternarTema}
      aria-label="Alternar entre tema claro e escuro"
      title="Alternar tema"
      className={className}
    >
      <Moon className="size-5 dark:hidden" aria-hidden="true" />
      <Sun className="hidden size-5 dark:block" aria-hidden="true" />
    </BotaoIcone>
  );
}
