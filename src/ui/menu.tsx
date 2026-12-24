"use client";

import { motion } from "motion/react";
import { DropdownMenu } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { useAbertoNaPagina } from "./aberto-na-pagina";
import { cn } from "./cn";

/** Menu que abre a partir de um botão. `gatilho` precisa ser um <button>. */
export function Menu({
  gatilho,
  lado,
  children,
}: {
  gatilho: ReactNode;
  /** De que lado do botão o menu abre; o padrão é embaixo. */
  lado?: "top";
  children: ReactNode;
}) {
  const [aberto, setAberto] = useAbertoNaPagina();

  return (
    <DropdownMenu.Root open={aberto} onOpenChange={setAberto}>
      <DropdownMenu.Trigger asChild>{gatilho}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          asChild
          align="end"
          side={lado}
          sideOffset={8}
          collisionPadding={8}
        >
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="z-40 max-h-(--radix-dropdown-menu-content-available-height) w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-cartao border border-linha bg-painel p-2 shadow-cartao"
          >
            {children}
          </motion.div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function SeparadorDoMenu() {
  return <DropdownMenu.Separator className="mx-1 my-2 h-px bg-linha" />;
}

export function ItemDoMenu({
  className,
  ...resto
}: ComponentProps<typeof DropdownMenu.Item>) {
  return (
    <DropdownMenu.Item
      className={cn(
        "flex min-h-controle select-none items-center gap-2 rounded-controle px-3 py-2 text-corpo",
        "data-[highlighted]:bg-fundo-recuo",
        className,
      )}
      {...resto}
    />
  );
}
