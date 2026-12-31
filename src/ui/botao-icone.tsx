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
        // O `IconButton` do Radix Themes, sem moldura, pelas classes dele.
        // Quadrado da altura do comando: 40, 36 na compacta, 48 no celular.
        "rt-reset rt-BaseButton rt-IconButton rt-r-size-3 rt-variant-ghost",
        "size-comando shrink-0 p-0",
        forte && "rt-high-contrast",
        className,
      )}
      // Sem este atributo o Themes não pinta o desligado, e a seta parada da
      // paginação ficava com a cara da que funciona.
      data-disabled={resto.disabled || undefined}
      {...resto}
    />
  );
}
