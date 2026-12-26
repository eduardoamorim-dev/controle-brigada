import { Label } from "radix-ui";
import { type ComponentProps, useId } from "react";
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
  // Não usa o `name`: com as páginas escondidas pelo Next, haveria id repetido.
  const id = useId();
  const descricao = erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined;

  return (
    <div className="grid grid-cols-1 content-start gap-2">
      <Label.Root htmlFor={id} className="text-sm font-medium text-tinta">
        {rotulo}
      </Label.Root>
      <input
        id={id}
        name={name}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricao}
        className={cn(
          // Altura do comando, recuo lateral de 12, borda de 1 px com 3:1.
          // O foco é o contorno de 2 px de toda a interface (globals.css).
          "min-h-comando w-full min-w-0 rounded-controle border bg-tela px-3 text-leitura text-tinta",
          "placeholder:text-discreto transition-colors duration-150",
          "disabled:cursor-not-allowed disabled:opacity-50",
          erro ? "border-vencido" : "border-borda-controle hover:border-apoio",
          className,
        )}
        {...resto}
      />
      {erro ? (
        <p id={`${id}-erro`} className="text-leitura text-vencido">
          {erro}
        </p>
      ) : ajuda ? (
        <p id={`${id}-ajuda`} className="text-leitura text-apoio">
          {ajuda}
        </p>
      ) : null}
    </div>
  );
}
