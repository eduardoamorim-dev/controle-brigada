import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Botão só com ícone: o desenho é pequeno, a área de toque não. */
export function BotaoIcone({ className, ...resto }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-toque shrink-0 items-center justify-center rounded-controle text-texto-suave lg:size-controle",
        "transition-colors duration-150 hover:bg-linha/50 hover:text-texto",
        className,
      )}
      {...resto}
    />
  );
}
