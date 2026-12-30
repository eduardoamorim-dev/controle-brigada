import { Badge } from "@radix-ui/themes";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// As cores do Themes; o texto e o fundo de cada uma são os nossos, que
// passam no contraste (radix.css).
const tons = {
  neutra: "gray",
  atencao: "amber",
  critica: "red",
  ok: "green",
} as const;

/**
 * Situação de um item. Sempre três sinais juntos: ícone, cor e palavra; quem
 * não distingue as cores lê pela forma e pelo texto. É o `Badge` do Radix
 * Themes no tamanho 3, com a letra de leitura (16; 14 na compacta) e 28 de
 * altura (radix.css).
 * Em coluna estreita o texto quebra DENTRO dela (radix.css).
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
    <Badge size="3" variant="soft" color={tons[tom]}>
      <Icone className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </Badge>
  );
}
