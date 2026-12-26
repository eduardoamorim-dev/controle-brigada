"use client";

import { Tooltip } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Em volta de onde houver dicas: uma só espera (200 ms) para todas, e passar
 * de um botão ao vizinho mostra a dica seguinte sem esperar de novo.
 */
export function ProvedorDeDicas({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delayDuration={200}>{children}</Tooltip.Provider>;
}

/**
 * O nome de um botão que só tem ícone, ao passar o ponteiro ou ao focar pelo
 * teclado. É um reforço para quem vê: o botão continua precisando do seu
 * `aria-label`. `children` precisa ser um <button> ou um <a>.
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
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={lado}
          sideOffset={8}
          collisionPadding={8}
          // Invertida (tinta com letra da cor da tela): destaca nos dois temas.
          className={cn(
            "z-50 rounded-md bg-tinta px-2 py-1 text-sm font-medium text-tela",
            className,
          )}
        >
          {texto}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
