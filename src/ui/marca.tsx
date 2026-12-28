import { cn } from "./cn";

/**
 * Símbolo provisório do produto, até existir uma marca definitiva. É
 * vermelho nos dois temas, pelo token próprio da marca: é identidade (brigada
 * de incêndio), e não a cor do botão principal, que é neutra.
 */
const tamanhos = {
  pequeno: "size-6",
  medio: "size-7",
  grande: "size-8",
} as const;

export function Simbolo({
  tamanho = "grande",
  className,
}: {
  tamanho?: keyof typeof tamanhos;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("shrink-0", tamanhos[tamanho], className)}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" className="fill-marca" />
      <path
        d="M10 16.5l4.2 4.2L22.5 12"
        className="stroke-sobre-marca"
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Marca({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2 max-[20rem]:flex-col max-[20rem]:items-start",
        className,
      )}
    >
      <Simbolo tamanho="medio" />
      <span className="min-w-0 text-subtitulo tracking-tight wrap-anywhere">
        Controle de Brigada
      </span>
    </span>
  );
}
