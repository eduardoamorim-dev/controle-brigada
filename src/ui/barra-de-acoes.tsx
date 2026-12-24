"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * `ref` de toda barra presa no pé. A altura dela muda com o aviso e com botões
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
 * Em página curta, tudo o que envolve a barra cresce até o pé da tela
 * (globals.css). A marca sai quando a barra sai, inclusive quando o Next só
 * esconde a página.
 */
function rodape(barra: HTMLElement | null) {
  if (!barra) return;
  const marcados: HTMLElement[] = [];
  for (let e = barra.parentElement; e; e = e.parentElement) {
    e.dataset.comBarra = "";
    marcados.push(e);
    if (e.tagName === "MAIN") break;
  }
  const parar = medirBarra(barra);
  return () => {
    parar?.();
    for (const e of marcados) delete e.dataset.comBarra;
  };
}

/**
 * Rodapé preso de formulário. Os botões encostam na direita do corpo, com o
 * principal por último: é a mesma ordem na tela e no teclado, então escreva
 * o Cancelar antes dele. No celular dividem a linha e o principal fica com o
 * que sobra (docs/design/sistema.md, seção 7).
 */
export function BarraDeAcoes({
  aviso,
  largura = "max-w-formulario",
  empilhada,
  children,
}: {
  /** Linha acima dos botões: o que ainda falta, o próximo da lista. */
  aviso?: ReactNode;
  /** A largura do corpo da página, quando não é a de formulário. */
  largura?: string;
  /** Na ronda, o principal vai sempre em uma linha só dele no celular. */
  empilhada?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={rodape}
      data-barra
      className="sticky bottom-0 z-10 -mx-pagina mt-auto border-t border-linha bg-fundo px-pagina pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <div className={cn("grid grid-cols-1 gap-3", largura)}>
        {aviso}
        {/* Esticados: se um rótulo dobrar a linha, o vizinho acompanha. No
            celular, o que não cabe em uma linha deixa o principal embaixo, na
            largura toda, e os outros dividindo a de cima por igual. */}
        <div
          className={cn(
            "flex flex-wrap items-stretch justify-end gap-3",
            "max-md:*:basis-28 max-md:*:grow max-md:*:not-last:min-w-fit max-md:*:last:grow-[999]",
            empilhada ? "max-md:*:last:basis-full" : "max-md:*:last:basis-48",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
