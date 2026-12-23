import { cn } from "./cn";

/** Símbolo provisório do produto, até existir uma marca definitiva. */
export function Simbolo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("size-8", className)}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" className="fill-acao" />
      <path
        d="M10 16.5l4.2 4.2L22.5 12"
        className="stroke-sobre-acao"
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
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Simbolo className="size-7" />
      <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight">
        Controle de Brigada
      </span>
    </span>
  );
}
