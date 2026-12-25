"use client";

import {
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileCheck,
  FileDown,
  FileSignature,
  FireExtinguisher,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Network,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId } from "react";
import { cn } from "@/ui/cn";
import { Simbolo } from "@/ui/marca";
import { hrefAceso, type ResumoDoMenu, useMenuDoApp } from "@/ui/menu-do-app";

const icones = {
  painel: LayoutDashboard,
  alertas: Bell,
  mural: Megaphone,
  equipamentos: FireExtinguisher,
  rondas: ClipboardCheck,
  nc: TriangleAlert,
  programacao: CalendarClock,
  checklists: ListChecks,
  pessoas: Users,
  brigada: Network,
  cargos: ShieldCheck,
  treinamentos: GraduationCap,
  regularizacao: FileCheck,
  atas: FileSignature,
  relatorios: FileDown,
  estrutura: Building2,
  empresa: Briefcase,
  auditoria: ScrollText,
} as const;

export type ItemDeMenu = {
  href: string;
  rotulo: string;
  icone: keyof typeof icones;
  /** Quantos faltam ler; zero não mostra nada. */
  porLer?: number;
};

export type GrupoDoMenu = { titulo?: string; itens: ItemDeMenu[] };

/** A empresa, em uma linha, no alto do menu. Leva ao Painel. */
export function Empresa({ nome }: { nome: string }) {
  const menu = useMenuDoApp();
  return (
    <Link
      href="/painel"
      title={nome}
      onClick={menu?.fechar}
      className="flex min-h-toque min-w-0 items-center gap-2 rounded-controle px-1 hover:bg-linha/50"
    >
      <Simbolo tamanho="medio" />
      <span className="min-w-0 truncate text-corpo font-semibold">{nome}</span>
    </Link>
  );
}

/** Conta ao cabeçalho das telas de estado o que há no menu. */
export function RegistrarMenu({ itens, empresa }: ResumoDoMenu) {
  const registrar = useMenuDoApp()?.registrar;
  // O texto, e não o objeto: a cada desenho do servidor viria um novo.
  const chave = JSON.stringify({ itens, empresa });
  useEffect(() => {
    registrar?.(JSON.parse(chave) as ResumoDoMenu);
  }, [chave, registrar]);
  return null;
}

export function Navegacao({ grupos }: { grupos: GrupoDoMenu[] }) {
  const aceso = hrefAceso(
    usePathname(),
    grupos.flatMap((g) => g.itens),
  );
  const menu = useMenuDoApp();
  const base = useId();

  return (
    <nav
      aria-label="Principal"
      className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto p-3"
    >
      {grupos.map(({ titulo, itens }) => (
        <div key={titulo ?? "inicio"}>
          {titulo && (
            <p
              id={`${base}-${titulo}`}
              className="px-3 pb-1 text-legenda text-texto-suave"
            >
              {titulo}
            </p>
          )}
          <ul
            aria-labelledby={titulo ? `${base}-${titulo}` : undefined}
            className="grid grid-cols-1 gap-1"
          >
            {itens.map(({ href, rotulo, icone, porLer }) => {
              const Icone = icones[icone];
              const ativo = href === aceso;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={href === aceso ? menu?.fechar : menu?.escolher}
                    aria-current={ativo ? "page" : undefined}
                    className={cn(
                      "flex min-h-toque items-center gap-2 rounded-controle px-3 py-2 text-corpo transition-colors duration-150 lg:min-h-controle",
                      ativo
                        ? "bg-linha font-medium text-texto"
                        : "text-texto-suave hover:bg-linha/50 hover:text-texto",
                    )}
                  >
                    <Icone
                      className="size-[18px] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 wrap-anywhere">{rotulo}</span>
                    {!!porLer && (
                      <span className="ml-auto rounded-2xl bg-atencao-suave px-2 text-legenda tabular-nums text-atencao">
                        {porLer}
                        <span className="sr-only"> não lidos</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
