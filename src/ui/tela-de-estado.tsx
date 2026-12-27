import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Ocupa o lugar de uma página que não pode ser mostrada: erro, sem acesso
 * ou endereço que não existe. As ações vêm como `children`.
 */
export function TelaDeEstado({
  icone: Icone,
  titulo,
  texto,
  erro = false,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  /** O ícone diz um erro: usa a cor do estado. */
  erro?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-acesso flex-col items-center py-16 text-center">
      <span
        className={cn(
          "flex size-12 items-center justify-center rounded-cartao border border-linha bg-fundo-recuo",
          erro ? "text-critico" : "text-texto-suave",
        )}
      >
        <Icone className="size-6" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-titulo wrap-anywhere">{titulo}</h1>
      <p className="mt-2 text-pretty text-corpo text-texto-suave">{texto}</p>
      {/* Largura inteira, com as ações no centro: quem quer o botão na largura
          da coluna (as telas de entrada) passa um filho com `w-full`. */}
      <div className="mt-6 flex w-full flex-wrap justify-center gap-3">
        {children}
      </div>
    </div>
  );
}
