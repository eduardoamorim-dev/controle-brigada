"use client";

import { Tooltip } from "@radix-ui/themes";
import { Tooltip as Primitivo } from "radix-ui";
import type { ReactNode } from "react";

/**
 * Em volta de onde houver dicas: uma só espera (200 ms) para todas, e passar
 * de um botão ao vizinho mostra a dica seguinte sem esperar de novo.
 */
export function ProvedorDeDicas({ children }: { children: ReactNode }) {
  return (
    <Primitivo.Provider delayDuration={200}>{children}</Primitivo.Provider>
  );
}

/**
 * O nome de um botão que só tem ícone, ao passar o ponteiro ou ao focar pelo
 * teclado. É um reforço para quem vê: o botão continua precisando do seu
 * `aria-label`. `children` precisa ser um <button> ou um <a>.
 *
 * É a dica do Radix Themes (invertida: destaca nos dois temas); a letra de 14
 * vem do arquivo de ajuste.
 */
export function Dica({
  texto,
  lado = "bottom",
  desligada = false,
  className,
  children,
}: {
  texto: string;
  lado?: "top" | "right" | "bottom" | "left";
  /** Quando o nome já está escrito ao lado (menu aberto), a dica sobra. */
  desligada?: boolean;
  /** Para a dica que só aparece em certa condição de tela (menu recolhido). */
  className?: string;
  children: ReactNode;
}) {
  if (desligada) return children;
  return (
    <Tooltip
      content={texto}
      side={lado}
      sideOffset={8}
      collisionPadding={8}
      className={className}
    >
      {children}
    </Tooltip>
  );
}
