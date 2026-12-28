import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

const tons = {
  neutra: "bg-semdado-fundo text-semdado",
  atencao: "bg-avencer-fundo text-avencer",
  critica: "bg-vencido-fundo text-vencido",
  ok: "bg-emdia-fundo text-emdia",
} as const;

/**
 * Situação de um item. Sempre três sinais juntos: ícone, cor e palavra; quem
 * não distingue as cores lê pela forma e pelo texto. Letra de 14, ícone de
 * 14, recuo de 10 e 4 (receita de componentes). Não muda com a densidade.
 */
export function Etiqueta({
  tom,
  icone: Icone,
  children,
}: {
  tom: keyof typeof tons;
  icone: LucideIcon;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        // `whitespace-normal`: dentro de uma célula de tabela (que não quebra
        // linha) o texto herdava o "não quebra" e saía da pastilha quando a
        // coluna era mais estreita que ele. Agora quebra dentro dela.
        "inline-flex max-w-full items-center gap-1.5 rounded-2xl px-2.5 py-1 text-sm font-medium whitespace-normal",
        tons[tom],
      )}
    >
      <Icone className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}
