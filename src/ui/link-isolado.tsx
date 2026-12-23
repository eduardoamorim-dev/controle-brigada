import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Link sozinho na linha: precisa da mesma área de toque de um botão. */
export function LinkIsolado({
  className,
  ...resto
}: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "inline-flex min-h-toque items-center justify-center rounded-controle px-2 text-apoio font-medium text-acao-texto hover:underline",
        className,
      )}
      {...resto}
    />
  );
}
