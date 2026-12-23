import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Ocupa o lugar de uma página que não pode ser mostrada: erro, sem acesso
 * ou endereço que não existe. As ações vêm como `children`.
 */
export function TelaDeEstado({
  icone: Icone,
  titulo,
  texto,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-acesso flex-col items-center py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-cartao border border-linha bg-painel text-acao-texto shadow-cartao">
        <Icone className="size-6" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-titulo wrap-anywhere">{titulo}</h1>
      <p className="mt-2 text-pretty text-corpo text-texto-suave">{texto}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>
    </div>
  );
}
