import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./cn";

/**
 * Link sozinho na linha: sublinhado sempre, com área de toque de 44 px no
 * computador e 48 no celular (a mesma altura de um campo).
 */
export function LinkIsolado({
  className,
  semSublinhado = false,
  ...resto
}: ComponentProps<typeof Link> & {
  /** Só para o voltar com seta, em que o desenho já diz que se clica. */
  semSublinhado?: boolean;
}) {
  return (
    <Link
      className={cn(
        "inline-flex min-h-campo items-center justify-center rounded-controle px-2 text-corpo font-medium text-texto",
        semSublinhado ? "hover:bg-fundo-recuo" : "link-sublinhado",
        className,
      )}
      {...resto}
    />
  );
}
