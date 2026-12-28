import { ChevronDown } from "lucide-react";
import { type ComponentProps, useId } from "react";

/**
 * Seletor com a aparência do Campo. É o `<select>` do próprio aparelho: no
 * celular abre a roda de escolha do sistema, que é o melhor alvo de toque, e
 * vai no formulário sem JavaScript. A seta é desenhada por cima, no lugar da
 * do navegador.
 */
export function Selecao({
  rotulo,
  erro,
  children,
  ...resto
}: Omit<ComponentProps<"select">, "id"> & { rotulo: string; erro?: string }) {
  const id = useId();
  return (
    <div className="grid grid-cols-1 content-start gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
      </label>
      <div className="relative">
        <select
          id={id}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          // `truncate`: o valor que não cabe termina em reticências, em vez de
          // ser cortado no meio da letra por baixo da seta.
          className="min-h-comando w-full min-w-0 appearance-none truncate rounded-controle border border-borda-controle bg-tela py-1 pr-9 pl-3 text-leitura text-tinta transition-colors duration-150 hover:bg-recuado disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-vencido"
          {...resto}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-apoio"
        />
      </div>
      {erro && (
        <p id={`${id}-erro`} className="text-leitura text-vencido">
          {erro}
        </p>
      )}
    </div>
  );
}
