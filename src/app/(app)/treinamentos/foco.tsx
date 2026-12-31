"use client";

import Link from "next/link";
import { type ComponentProps, useEffect } from "react";

// Trocar de página leva embora o que tinha o foco, e ele cairia no corpo. Quem
// sai pede aqui, e quem chega entrega.
let pedido: "titulo" | "lista" | undefined;

export function pedirFoco(onde: "titulo" | "lista") {
  pedido = onde;
}

/** Na tela que chega. Use `key` para chegar de novo na mesma rota. */
export function FocoAoChegar({ onde }: { onde: "titulo" | "lista" }) {
  useEffect(() => {
    if (pedido !== onde) return;
    // Depois de a página estar à vista.
    const quadro = requestAnimationFrame(() => {
      pedido = undefined;
      const alvo = [
        ...document.querySelectorAll<HTMLElement>(
          onde === "titulo" ? "main h1" : "main [data-turma-link]",
        ),
      ].find((e) => e.offsetParent);
      if (onde === "titulo") alvo?.setAttribute("tabindex", "-1");
      alvo?.focus();
    });
    return () => cancelAnimationFrame(quadro);
  }, [onde]);
  return null;
}

/**
 * O nome de uma turma na lista, pelo id dela. Pelo id e não pelo texto: duas
 * turmas podem ter o mesmo nome e a mesma data. A lista tem duas formas
 * (tabela e linhas) e, antes de medir, as duas estão na página com uma
 * escondida: vale a que está à vista.
 */
export function nomeDaTurma(id: string) {
  return [
    ...document.querySelectorAll<HTMLElement>(
      `main [data-turma="${CSS.escape(id)}"] [data-turma-link]`,
    ),
  ].find((e) => e.offsetParent);
}

/**
 * Se o elemento aparece na tela, ao menos em parte. Serve para devolver o
 * foco sem mover a página: quem rolou a lista para longe não quer voltar ao
 * começo só porque o foco tinha ficado lá atrás.
 *
 * O que está atrás da barra de cima (presa) ou da barra de baixo do celular
 * não aparece para ninguém. A medida das duas é a folga de rolagem que a
 * página já declara (globals.css), a mesma que o navegador usa ao levar o
 * foco para a vista.
 */
export function aparece(e: Element) {
  const r = e.getBoundingClientRect();
  const folga = getComputedStyle(document.documentElement);
  const topo = Number.parseFloat(folga.scrollPaddingTop) || 0;
  const pe = Number.parseFloat(folga.scrollPaddingBottom) || 0;
  return r.bottom > topo && r.top < innerHeight - pe;
}

export function LinkDePagina(props: ComponentProps<typeof Link>) {
  return <Link {...props} onNavigate={() => pedirFoco("lista")} />;
}
