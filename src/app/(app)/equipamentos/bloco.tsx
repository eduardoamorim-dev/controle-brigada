"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { cn } from "@/ui/cn";

/** Parte do formulário que abre e fecha. Fechada, continua no HTML. */
export function Bloco({
  titulo,
  texto,
  aberto,
  aoAlternar,
  children,
}: {
  titulo: string;
  texto?: string;
  aberto: boolean;
  aoAlternar: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0 rounded-cartao border border-linha bg-painel shadow-cartao">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={id}
        onClick={aoAlternar}
        className="flex min-h-14 w-full items-center gap-3 rounded-cartao px-cartao py-2 text-left"
      >
        <ChevronRight
          className={cn(
            "size-5 shrink-0 motion-safe:transition-transform motion-safe:duration-200",
            aberto && "rotate-90",
          )}
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block text-subtitulo">{titulo}</span>
          {texto && (
            <span className="block text-corpo text-texto-suave">{texto}</span>
          )}
        </span>
      </button>
      <div id={id} className={cn("p-cartao pt-0", !aberto && "hidden")}>
        {children}
      </div>
    </div>
  );
}
