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
        // Quadrado da altura do comando: 40, 36 na compacta, 48 no celular.
        "inline-flex size-comando shrink-0 items-center justify-center rounded-controle",
        forte ? "text-tinta" : "text-apoio",
        "transition-colors duration-150 hover:bg-recuado hover:text-tinta",
        className,
      )}
      {...resto}
    />
  );
}
