import { type ComponentProps, useId } from "react";

/** `<select>` do próprio aparelho, com a aparência do Campo. */
export function Selecao({
  rotulo,
  erro,
  children,
  ...resto
}: Omit<ComponentProps<"select">, "id"> & { rotulo: string; erro?: string }) {
  const id = useId();
  return (
    <div className="grid grid-cols-1 content-start gap-2">
      <label htmlFor={id} className="text-corpo font-medium">
        {rotulo}
      </label>
      <select
        id={id}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        className="min-h-campo w-full rounded-controle border border-linha-forte bg-painel px-3 text-corpo text-texto aria-invalid:border-critico"
        {...resto}
      >
        {children}
      </select>
      {erro && (
        <p id={`${id}-erro`} className="text-corpo text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
