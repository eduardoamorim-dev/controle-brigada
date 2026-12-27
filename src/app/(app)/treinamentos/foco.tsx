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

export function LinkDePagina(props: ComponentProps<typeof Link>) {
  return <Link {...props} onNavigate={() => pedirFoco("lista")} />;
}
