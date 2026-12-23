"use client";

import { Copy, Ellipsis, Trash2 } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { BotaoIcone } from "@/ui/botao-icone";
import { classesDoBotao } from "@/ui/classes-botao";
import { ItemDoMenu, Menu } from "@/ui/menu";
import { type CargoAExcluir, ExcluirCargo } from "./excluir-cargo";

export function AcoesDoCargo({
  podeExcluir,
  ...cargo
}: CargoAExcluir & { podeExcluir: boolean }) {
  const [excluindo, setExcluindo] = useState(false);
  const mais = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setExcluindo(false), []);

  return (
    <div className="flex items-center gap-2">
      <Link
        href={`/empresa/cargos/${cargo.id}`}
        className={classesDoBotao({
          variante: "secundario",
          className: "flex-1 md:flex-none",
        })}
        aria-label={`Editar cargo ${cargo.nome}`}
      >
        Editar cargo
      </Link>
      <Menu
        gatilho={
          <BotaoIcone
            ref={mais}
            forte
            aria-label={`Mais ações de ${cargo.nome}`}
            className="ml-auto"
          >
            <Ellipsis className="size-5" aria-hidden="true" />
          </BotaoIcone>
        }
      >
        <ItemDoMenu asChild>
          <Link href={`/empresa/cargos/novo?de=${cargo.id}`}>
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
    </div>
  );
}
