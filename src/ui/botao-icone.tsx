import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Botão só com ícone: o desenho é pequeno, a área de toque não. */
export function BotaoIcone({
  className,
  forte = false,
  ...resto
}: ComponentProps<"button"> & {
  /** Na cor do texto, para o botão que é a única saída de um item. */
  forte?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-toque shrink-0 items-center justify-center rounded-controle lg:size-controle",
        forte ? "text-texto" : "text-texto-suave",
        "transition-colors duration-150 hover:bg-linha/50 hover:text-texto",
        className,
      )}
      {...resto}
    />
  );
}
