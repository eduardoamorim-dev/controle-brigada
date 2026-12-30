"use client";

import { useLayoutEffect } from "react";

/**
 * As telas de acesso não têm a barra de baixo do sistema, mas a rolagem da
 * página reserva o lugar dela no celular (globals.css, `--barra-de-acoes`).
 * Com essa folga, a primeira letra digitada fazia a página descer sem motivo,
 * na letra grande. Enquanto uma tela de acesso está À VISTA, a folga é zero.
 *
 * Por que um efeito, e não uma regra de estilo dentro do layout: ao navegar
 * por dentro (entrar sem recarregar), o Next não desmonta a tela anterior,
 * guarda-a escondida. Uma regra de estilo num trecho escondido continua
 * valendo para a página toda, e a área logada ficava sem a folga: controles
 * recebiam o foco atrás da barra de baixo. Os efeitos, o Next desliga ao
 * esconder a tela e religa ao mostrá-la de novo. É como `medirBarra`
 * (src/ui/barra-de-acoes.tsx) escreve e devolve a mesma medida na inspeção.
 */
export function SemBarraDeBaixo() {
  useLayoutEffect(() => {
    const raiz = document.documentElement.style;
    raiz.setProperty("--barra-de-acoes", "0px");
    return () => {
      // Só tira o que é dela: se a barra da inspeção já escreveu a medida
      // dela, essa fica.
      if (raiz.getPropertyValue("--barra-de-acoes") === "0px") {
        raiz.removeProperty("--barra-de-acoes");
      }
    };
  }, []);
  return null;
}
