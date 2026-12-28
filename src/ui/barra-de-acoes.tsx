"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * `ref` da barra presa no pé da inspeção, a única que existe. A altura dela muda com o aviso e com botões
 * em duas linhas, e duas coisas dependem dela (globals.css e recado.tsx): o que
 * recebe o foco rola para cima da barra, e o recado aparece acima dela. Quando
 * a barra sai da tela (o Next a guarda escondida), a medida é retirada.
 */
export function medirBarra(barra: HTMLElement | null) {
  if (!barra) return;
  const raiz = document.documentElement.style;
  const observador = new ResizeObserver(() =>
    raiz.setProperty("--barra-de-acoes", `${barra.offsetHeight}px`),
  );
  observador.observe(barra);
  // Área de texto alta aparece em parte e o navegador não rola: sem isto, o
  // pé dela fica atrás da barra.
  const aoFocar = ({ target }: FocusEvent) => {
    if (
      target instanceof HTMLTextAreaElement &&
      !barra.contains(target) &&
      target.getBoundingClientRect().bottom > barra.getBoundingClientRect().top
    ) {
      target.scrollIntoView({ block: "nearest" });
    }
  };
  document.addEventListener("focusin", aoFocar);
  return () => {
    document.removeEventListener("focusin", aoFocar);
    observador.disconnect();
    raiz.removeProperty("--barra-de-acoes");
  };
}

/**
 * As ações no fim do formulário, no fluxo da página (nada preso no pé). Os
 * botões encostam na direita, com o principal por último: escreva o Cancelar
 * antes dele. No celular se empilham, na largura toda, com o principal em
 * cima.
 */
export function BarraDeAcoes({
  aviso,
  largura = "w-full",
  children,
}: {
  /** Linha acima dos botões: o que ainda falta, o próximo da lista. */
  aviso?: ReactNode;
  /** A largura do bloco; sem isto, a da página, para acabar na borda dela. */
  largura?: string;
  children: ReactNode;
}) {
  return (
    <div data-acoes className={cn("mt-2 grid grid-cols-1 gap-3", largura)}>
      {aviso}
      <div className="flex flex-wrap items-center justify-end gap-3 max-md:flex-col max-md:items-stretch max-md:*:min-h-12 max-md:*:last:order-first">
        {children}
      </div>
    </div>
  );
}
