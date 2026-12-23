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
      <label htmlFor={id} className="text-corpo font-medium">
        {rotulo}
      </label>
      {ajuda && (
        <p id={`${id}-ajuda`} className="text-corpo text-texto-suave">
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
        className="w-full rounded-controle border border-linha-forte bg-painel px-4 py-3 text-corpo text-texto aria-invalid:border-critico"
        {...resto}
      />
      {erro && (
        <p id={`${id}-erro`} className="text-corpo text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
