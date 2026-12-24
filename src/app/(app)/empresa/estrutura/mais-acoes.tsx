"use client";

import { Ellipsis, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import { BotaoIcone } from "@/ui/botao-icone";
import { ItemDoMenu, Menu } from "@/ui/menu";

export type Acao = {
  rotulo: string;
  icone: LucideIcon;
  perigo?: boolean;
  /** `foco` é o "⋯", para a janela devolver o foco a ele. */
  fazer: (foco: HTMLElement | null) => void;
};

/** O "⋯" de uma unidade, edificação ou local. */
export function MaisAcoes({
  de,
  rotulo: nome,
  acoes,
}: {
  de?: string;
  /** Quando "de" não se encaixa na frase. */
  rotulo?: string;
  acoes: Acao[];
}) {
  const botao = useRef<HTMLButtonElement>(null);
  if (acoes.length === 0) return null;
  return (
    <Menu
      gatilho={
        <BotaoIcone
          ref={botao}
          forte
          aria-label={nome ?? `Mais ações de ${de}`}
        >
          <Ellipsis className="size-5" aria-hidden="true" />
        </BotaoIcone>
      }
    >
      {acoes.map(({ rotulo, icone: Icone, perigo, fazer }) => (
        <ItemDoMenu
          key={rotulo}
          className={perigo ? "text-critico" : undefined}
          onSelect={() => fazer(botao.current)}
        >
          <Icone className="size-5 shrink-0" aria-hidden="true" />
          {rotulo}
        </ItemDoMenu>
      ))}
    </Menu>
  );
}
