"use client";

import { LayoutDashboard, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/ui/cn";

const icones = { painel: LayoutDashboard, cargos: ShieldCheck } as const;

export type ItemDeMenu = {
  href: string;
  rotulo: string;
  icone: keyof typeof icones;
};

export function Navegacao({ itens }: { itens: ItemDeMenu[] }) {
  const caminho = usePathname();

  return (
    <nav aria-label="Principal" className="grid gap-0.5">
      {itens.map(({ href, rotulo, icone }) => {
        const Icone = icones[icone];
        const ativo = caminho === href || caminho.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={ativo ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-controle px-2.5 text-sm transition-colors duration-150",
              ativo
                ? "bg-painel font-medium text-texto shadow-[0_0_0_1px_var(--linha)]"
                : "text-texto-suave hover:bg-linha/50 hover:text-texto",
            )}
          >
            <Icone className="size-[18px] shrink-0" aria-hidden="true" />
            <span className="truncate">{rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}
