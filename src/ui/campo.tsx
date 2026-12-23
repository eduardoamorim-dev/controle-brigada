import { Label } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "./cn";

type Props = Omit<ComponentProps<"input">, "id"> & {
  rotulo: string;
  name: string;
  ajuda?: string;
  erro?: string;
};

/** Rótulo, campo de texto, ajuda e erro, já ligados para leitores de tela. */
export function Campo({
  rotulo,
  name,
  ajuda,
  erro,
  className,
  ...resto
}: Props) {
  const id = `campo-${name}`;
  const descricao = erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined;

  return (
    <div className="grid grid-cols-1 gap-2">
      <Label.Root htmlFor={id} className="text-sm font-medium text-texto">
        {rotulo}
      </Label.Root>
      <input
        id={id}
        name={name}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricao}
        className={cn(
          "min-h-12 w-full rounded-controle border bg-painel px-4 text-corpo text-texto",
          "placeholder:text-texto-suave/70 transition-[border-color,box-shadow] duration-150",
          "focus-visible:outline-none focus-visible:ring-4",
          erro
            ? "border-critico focus-visible:ring-critico/15"
            : "border-linha-forte hover:border-texto-suave focus-visible:border-foco focus-visible:ring-foco/10",
          className,
        )}
        {...resto}
      />
      {erro ? (
        <p id={`${id}-erro`} className="text-sm text-critico">
          {erro}
        </p>
      ) : ajuda ? (
        <p id={`${id}-ajuda`} className="text-sm text-texto-suave">
          {ajuda}
        </p>
      ) : null}
    </div>
  );
}
