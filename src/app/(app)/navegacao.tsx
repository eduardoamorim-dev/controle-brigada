"use client";

import {
  Bell,
  Building2,
  ClipboardCheck,
  FireExtinguisher,
  LayoutDashboard,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/ui/cn";

const icones = {
  painel: LayoutDashboard,
  alertas: Bell,
  equipamentos: FireExtinguisher,
  rondas: ClipboardCheck,
  nc: TriangleAlert,
  pessoas: Users,
  cargos: ShieldCheck,
  estrutura: Building2,
  auditoria: ScrollText,
} as const;

export type ItemDeMenu = {
  href: string;
  rotulo: string;
  icone: keyof typeof icones;
};

export function Navegacao({
  itens,
  aoEscolher,
}: {
  itens: ItemDeMenu[];
  aoEscolher?: () => void;
}) {
  const caminho = usePathname();

  return (
    <nav
      aria-label="Principal"
      className="grid min-h-0 flex-1 grid-cols-1 content-start gap-1 overflow-y-auto p-3"
    >
      {itens.map(({ href, rotulo, icone }) => {
        const Icone = icones[icone];
        const ativo = caminho === href || caminho.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={aoEscolher}
            aria-current={ativo ? "page" : undefined}
            className={cn(
              "flex min-h-controle items-center gap-2 rounded-controle px-3 py-2 text-corpo transition-colors duration-150",
              ativo
                ? "bg-painel font-medium text-texto shadow-[0_0_0_1px_var(--linha)]"
                : "text-texto-suave hover:bg-linha/50 hover:text-texto",
            )}
          >
            <Icone className="size-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">{rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}
