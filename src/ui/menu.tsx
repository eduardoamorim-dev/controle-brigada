"use client";

import { DropdownMenu } from "@radix-ui/themes";
import type { ComponentProps, ReactNode } from "react";
import { useAbertoNaPagina } from "./aberto-na-pagina";
import { naoAbrirTravado } from "./travavel";

/**
 * Menu que abre a partir de um botão: o DropdownMenu do Radix Themes.
 * `gatilho` precisa ser um <button>. A altura do item (a do controle), a
 * letra de 16 e as larguras vêm do arquivo de ajuste.
 */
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
      {/* O menu abre ao apertar o ponteiro, e isso chega até a um botão
          travado pelo grupo em volta: travado, não abre. */}
      <DropdownMenu.Trigger onPointerDown={naoAbrirTravado}>
        {gatilho}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        // `soft`: o item sob o ponteiro ganha um fundo leve, e não a tinta
        // cheia, que em menu de ações pesa demais.
        variant="soft"
        size="2"
        align="end"
        side={lado}
        sideOffset={8}
        collisionPadding={8}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export function SeparadorDoMenu() {
  return <DropdownMenu.Separator />;
}

export function ItemDoMenu(props: ComponentProps<typeof DropdownMenu.Item>) {
  return <DropdownMenu.Item {...props} />;
}
