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
  Menu as IconeDeMenu,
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
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId } from "react";
import { cn } from "@/ui/cn";
import { Dica } from "@/ui/dica";
import { Simbolo } from "@/ui/marca";
import { hrefAceso, type ResumoDoMenu, useMenuDoApp } from "@/ui/menu-do-app";
import { BotaoLerQr } from "../_ler-qr/botao-ler-qr";
import { naAbaVencimentos } from "./painel/_vencimentos/endereco";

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
      // Item alto, de 48. Recolhido, sobra só o símbolo, no meio dos 40.
      className="flex h-12 min-w-0 items-center gap-2 rounded-controle px-2 transition-colors duration-150 hover:bg-borda/50 recolhido:justify-center recolhido:px-0"
    >
      <Simbolo tamanho="medio" />
      <span className="min-w-0 truncate text-leitura font-semibold recolhido:sr-only">
        {nome}
      </span>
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

// Item do menu: 32 de altura no computador e 48 onde se toca (a gaveta), 8
// de recuo, 8 entre ícone e texto. O da tela atual tem fundo claro, letra
// mais pesada e um contorno de 1 px por dentro, com 3:1 contra o menu; o
// contorno é sombra interna, para não deslocar ícone nem texto. Recolhido,
// vira um quadrado de 40 com o ícone no meio.
const ITEM = cn(
  "flex min-h-8 items-center gap-2 rounded-controle px-2 py-1 text-leitura text-apoio transition-colors duration-150 max-lg:min-h-12",
  "hover:bg-borda/50 hover:text-tinta",
  "aria-[current=page]:bg-tela aria-[current=page]:font-medium aria-[current=page]:text-tinta aria-[current=page]:shadow-[inset_0_0_0_1px_var(--color-borda-controle)]",
  "recolhido:size-10 recolhido:justify-center recolhido:px-0",
);

export function Navegacao({ grupos }: { grupos: GrupoDoMenu[] }) {
  const aceso = hrefAceso(
    usePathname(),
    grupos.flatMap((g) => g.itens),
    useSearchParams(),
  );
  const menu = useMenuDoApp();
  const base = useId();

  return (
    // 16 entre os grupos; dentro de cada um, 4 entre os itens.
    <nav
      aria-label="Principal"
      // relative: o texto só para leitor de tela é absoluto e, sem um pai
      // posicionado, alargaria a área que rola. Recolhido, a barra de rolagem
      // some (a roda e o teclado continuam rolando): com ela, os 40 do item
      // não caberiam nos 56 do menu.
      className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto p-2 [scrollbar-width:thin] recolhido:[scrollbar-width:none]"
    >
      {grupos.map(({ titulo, itens }) => (
        <div key={titulo ?? "inicio"} className="flex flex-col gap-1">
          {titulo && (
            <>
              <p
                id={`${base}-${titulo}`}
                className="flex h-8 items-center px-2 text-sm font-medium text-discreto recolhido:hidden"
              >
                {titulo}
              </p>
              {/* Recolhido, o nome do grupo vira um tracinho na mesma altura:
                  os ícones não mudam de lugar. */}
              <span
                aria-hidden="true"
                className="hidden h-8 w-10 items-center justify-center recolhido:flex"
              >
                <span className="h-px w-4 bg-borda-controle" />
              </span>
            </>
          )}
          <ul
            aria-labelledby={titulo ? `${base}-${titulo}` : undefined}
            className="flex flex-col gap-1"
          >
            {itens.map(({ href, rotulo, icone, porLer }) => {
              const Icone = icones[icone];
              const ativo = href === aceso;
              return (
                <li key={href}>
                  {/* A dica só existe com o menu recolhido: aberto, o nome
                      já está escrito ao lado do ícone. */}
                  <Dica
                    texto={porLer ? `${rotulo} · ${porLer} por ler` : rotulo}
                    lado="right"
                    className="hidden menu-recolhido:block"
                  >
                    <Link
                      href={href}
                      onClick={href === aceso ? menu?.fechar : menu?.escolher}
                      aria-current={ativo ? "page" : undefined}
                      className={ITEM}
                    >
                      <Icone className="size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 wrap-anywhere recolhido:sr-only">
                        {rotulo}
                      </span>
                      {!!porLer && (
                        <span className="ml-auto rounded-2xl bg-avencer-fundo px-2 text-sm font-medium tabular-nums text-avencer recolhido:sr-only">
                          {porLer}
                          <span className="sr-only"> não lidos</span>
                        </span>
                      )}
                    </Link>
                  </Dica>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

// O que a barra de baixo do celular mostra, nesta ordem, se a pessoa tiver o
// item no menu: no máximo três, mais o "Mais", que abre o menu inteiro. No
// meio vai o "Ler QR", o gesto principal de quem faz ronda, para quem o
// servidor disser que lê (ver layout.tsx). Só
// entram nomes curtos: em 360 de largura cada destino tem 86 px, e nome
// cortado não vale.
const NA_BARRA = ["/painel", "/rondas", "/mural", naAbaVencimentos(), "/atas"];

const DESTINO =
  "flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-controle text-sm text-apoio aria-[current=page]:font-medium aria-[current=page]:text-tinta";

/**
 * Barra de baixo do celular (abaixo de 768): 64 mais a área segura, presa no
 * pé. Os destinos saem do menu que o servidor já filtrou por permissão; nada
 * aqui decide acesso. Some quando a página tem barra de ações (globals.css).
 */
export function BarraDeBaixo({
  grupos,
  leQr,
}: {
  grupos: GrupoDoMenu[];
  /** Decidido no servidor: a mesma condição do botão das telas. */
  leQr: boolean;
}) {
  const todos = grupos.flatMap((g) => g.itens);
  const menu = useMenuDoApp();
  const destinos = NA_BARRA.flatMap((href) =>
    todos.filter((i) => i.href === href),
  ).slice(0, 3);
  // Só entre o que a barra mostra: sem "Alertas" nela, a aba Vencimentos deixa
  // o "Início" aceso, em vez de nenhum.
  const aceso = hrefAceso(usePathname(), destinos, useSearchParams());
  // Com o leitor, ele fica no meio: dois destinos antes, o resto depois.
  const antes = leQr ? destinos.slice(0, 2) : destinos;
  const depois = leQr ? destinos.slice(2) : [];
  const destino = ({ href, rotulo, icone, porLer }: ItemDeMenu) => {
    const Icone = icones[icone];
    return (
      <Link
        key={href}
        href={href}
        aria-current={href === aceso ? "page" : undefined}
        className={DESTINO}
      >
        <span className="relative">
          <Icone className="size-5" aria-hidden="true" />
          {!!porLer && (
            // Um ponto: o número está no menu e no próprio Mural.
            <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-avencer" />
          )}
        </span>
        <span>
          {rotulo}
          {!!porLer && <span className="sr-only">, {porLer} não lidos</span>}
        </span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Atalhos"
      data-barra-de-baixo
      className="sticky bottom-0 z-10 grid shrink-0 auto-cols-fr grid-flow-col items-center gap-1 border-t border-borda bg-tela px-2 pb-[env(safe-area-inset-bottom)] min-h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden"
    >
      {antes.map(destino)}
      {leQr && <BotaoLerQr naBarra />}
      {depois.map(destino)}
      <button
        type="button"
        aria-haspopup="dialog"
        className={DESTINO}
        onClick={(e) => menu?.abrir(e.currentTarget)}
      >
        <IconeDeMenu className="size-5" aria-hidden="true" />
        Mais
      </button>
    </nav>
  );
}
