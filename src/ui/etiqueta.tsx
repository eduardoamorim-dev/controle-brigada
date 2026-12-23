import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

const tons = {
  neutra: "bg-fundo-recuo text-texto",
  atencao: "bg-atencao-suave text-atencao",
  critica: "bg-critico-suave text-critico",
  ok: "bg-ok-suave text-ok",
} as const;

/** Situação de um item. Sempre ícone e texto: cor sozinha não diz nada. */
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
        "inline-flex max-w-full items-center gap-1 rounded-full px-3 py-1 text-legenda",
        tons[tom],
      )}
    >
      <Icone className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}
