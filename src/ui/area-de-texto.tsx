import { type ComponentProps, useId } from "react";

/** `<textarea>` com a aparência do Campo. */
export function AreaDeTexto({
  rotulo,
  ajuda,
  erro,
  ...resto
}: Omit<ComponentProps<"textarea">, "id"> & {
  rotulo: string;
  ajuda?: string;
  erro?: string;
}) {
  const id = useId();
  return (
    <div className="grid grid-cols-1 content-start gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
      </label>
      {ajuda && (
        <p id={`${id}-ajuda`} className="text-leitura text-apoio">
          {ajuda}
        </p>
      )}
      <textarea
        id={id}
        rows={8}
        aria-invalid={erro ? true : undefined}
        aria-describedby={
          [ajuda && `${id}-ajuda`, erro && `${id}-erro`]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className="w-full min-w-0 rounded-controle border border-borda-controle bg-tela px-3 py-2 text-leitura text-tinta transition-colors duration-150 placeholder:text-discreto hover:border-apoio disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-vencido"
        {...resto}
      />
      {erro && (
        <p id={`${id}-erro`} className="text-leitura text-vencido">
          {erro}
        </p>
      )}
    </div>
  );
}
