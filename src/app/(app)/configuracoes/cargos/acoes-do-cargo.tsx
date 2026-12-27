"use client";

import { Copy, Ellipsis, Trash2 } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { enderecoDoNovoCargo } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { BotaoIcone } from "@/ui/botao-icone";
import { ItemDoMenu, Menu } from "@/ui/menu";
import { type CargoAExcluir, ExcluirCargo } from "./excluir-cargo";

/** O "⋯" da linha do cargo: duplicar e, para quem pode, excluir. */
export function AcoesDoCargo({
  podeExcluir,
  ...cargo
}: CargoAExcluir & { podeExcluir: boolean }) {
  const [excluindo, setExcluindo] = useState(false);
  const mais = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setExcluindo(false), []);

  return (
    <>
      <Menu
        gatilho={
          <BotaoIcone ref={mais} aria-label={`Mais ações de ${cargo.nome}`}>
            <Ellipsis className="size-5" aria-hidden="true" />
          </BotaoIcone>
        }
      >
        <ItemDoMenu asChild>
          <Link href={enderecoDoNovoCargo(cargo.id)}>
            <Copy className="size-5 shrink-0" aria-hidden="true" />
            Duplicar cargo
          </Link>
        </ItemDoMenu>
        {podeExcluir && (
          <ItemDoMenu
            className="text-critico"
            onSelect={() => setExcluindo(true)}
          >
            <Trash2 className="size-5 shrink-0" aria-hidden="true" />
            Excluir cargo
          </ItemDoMenu>
        )}
      </Menu>

      <ExcluirCargo
        {...cargo}
        aberto={excluindo}
        aoFechar={() => setExcluindo(false)}
        devolverFocoA={mais.current}
      />
    </>
  );
}
