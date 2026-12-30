"use client";

import {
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
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef } from "react";
import { cn } from "@/ui/cn";
import { Dica } from "@/ui/dica";
import { Simbolo } from "@/ui/marca";
import {
  hrefAceso,
  type ResumoDoMenu,
  useMenuDoApp,
  useTrilha,
} from "@/ui/menu-do-app";
import { BotaoLerQr } from "../_ler-qr/botao-ler-qr";
import { naoLidos } from "./nao-lidos";

const icones = {
  painel: LayoutDashboard,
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
      // Item de 40. Recolhido, sobra só o símbolo, no meio dos 40.
      className="flex h-10 min-w-0 items-center gap-3 rounded-controle px-2 transition-colors duration-150 hover:bg-tinta/5 recolhido:justify-center recolhido:px-0"
    >
      {/* Recua 2 de cada lado: fica centrado sobre os ícones de 20, e o nome
          cai na linha dos nomes dos itens. */}
      <Simbolo tamanho="pequeno" className="-mx-0.5" />
      <span className="min-w-0 truncate text-leitura font-medium recolhido:sr-only">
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

// Item do menu: 40 de altura (36 na compacta e em janela baixa) e 48 onde se
// toca (a gaveta), ícone de 20 e 12 até o nome. O da tela atual é uma pastilha
// preenchida com o texto em 600, para se ver de relance.
const ITEM = cn(
  "group flex min-h-10 items-center gap-3 rounded-controle px-2 py-1 text-leitura font-medium text-tinta transition-colors duration-150",
  "compacta:min-h-9 max-lg:min-h-12 lg:[@media(height<54rem)]:min-h-9",
  "hover:bg-tinta/5 aria-[current=page]:font-semibold",
  // No escuro a pastilha precisa ser mais forte. Com o mouse em cima, não muda.
  "aria-[current=page]:bg-tinta/10 aria-[current=page]:hover:bg-tinta/10",
  "dark:aria-[current=page]:bg-tinta/14 dark:aria-[current=page]:hover:bg-tinta/14",
  "recolhido:size-10 recolhido:justify-center recolhido:px-0",
);

export function Navegacao({ grupos }: { grupos: GrupoDoMenu[] }) {
  const aceso = hrefAceso(
    usePathname(),
    grupos.flatMap((g) => g.itens),
  );
  const menu = useMenuDoApp();
  const base = useId();
  const nav = useRef<HTMLElement>(null);
  // Em janela baixa o menu rola: o item atual entra à vista.
  useEffect(() => {
    if (!aceso) return;
    nav.current
      ?.querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest" });
  }, [aceso]);

  return (
    // 24 entre os grupos; dentro de cada um, 2 entre os itens.
    <nav
      ref={nav}
      aria-label="Principal"
      // relative: o texto só para leitor de tela é absoluto e, sem um pai
      // posicionado, alargaria a área que rola. Recolhido, a barra de rolagem
      // some (a roda e o teclado continuam rolando): com ela, os 40 do item
      // não caberiam nos 56 do menu.
      /* Sem barra de rolagem à vista. As pontas esmaecem na medida do
         recuo: parado no topo nada some, e o que continua embaixo se vê. */
      className="relative flex min-h-0 flex-1 scroll-py-4 flex-col gap-6 overflow-x-hidden overflow-y-auto p-4 [--esmaecer:1rem] [mask-image:linear-gradient(transparent,#000_var(--esmaecer),#000_calc(100%-var(--esmaecer)),transparent)] [scrollbar-width:none] recolhido:px-2 lg:[@media(height<54rem)]:scroll-py-2 lg:[@media(height<54rem)]:gap-4 lg:[@media(height<54rem)]:py-2 lg:[@media(height<54rem)]:[--esmaecer:0.5rem]"
    >
      {grupos.map(({ titulo, itens }) => (
        <div key={titulo ?? "inicio"} className="flex flex-col gap-1">
          {titulo && (
            <>
              <p
                id={`${base}-${titulo}`}
                className="flex h-6 items-center px-2 text-leitura leading-6 font-medium text-discreto recolhido:hidden"
              >
                {titulo}
              </p>
              {/* Recolhido, o nome do grupo vira um tracinho na mesma altura:
                  os ícones não mudam de lugar. */}
              <span
                aria-hidden="true"
                className="hidden h-7 w-10 items-center justify-center recolhido:flex"
              >
                <span className="h-px w-4 bg-borda-controle" />
              </span>
            </>
          )}
          <ul
            aria-labelledby={titulo ? `${base}-${titulo}` : undefined}
            className="flex flex-col gap-0.5"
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
                      <Icone
                        className="size-5 shrink-0 text-discreto group-hover:text-tinta group-aria-[current=page]:text-tinta max-lg:size-6"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 wrap-anywhere recolhido:sr-only">
                        {rotulo}
                      </span>
                      {!!porLer && (
                        <span className="ml-auto rounded-2xl bg-avencer-fundo px-2 text-leitura font-medium tabular-nums text-avencer recolhido:sr-only">
                          {/* O número é o que se vê; o leitor de tela ouve a
                              frase inteira, com o singular certo. */}
                          <span aria-hidden="true">{porLer}</span>
                          <span className="sr-only">{naoLidos(porLer)}</span>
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
// servidor disser que lê (ver layout.tsx). Só entram nomes curtos: com a
// letra 16 em 360 de largura cada um dos cinco lugares tem 65 px, e nome
// cortado não vale.
const NA_BARRA = ["/painel", "/rondas", "/mural", "/atas"];

// `flex-auto` só vale no modo apertado da barra (ver BarraDeBaixo): cada
// destino fica do tamanho do nome mais uma parte igual da sobra.
const DESTINO =
  "flex h-12 min-w-0 flex-auto flex-col items-center justify-center gap-0.5 rounded-controle text-leitura text-apoio aria-[current=page]:font-medium aria-[current=page]:text-tinta";

/**
 * Barra de baixo do celular (abaixo de 768): 64 mais a área segura, presa no
 * pé. Os destinos saem do menu que o servidor já filtrou por permissão; nada
 * aqui decide acesso. É a única coisa presa no pé. Some na tela inteira da
 * inspeção (globals.css) e na tela que não pode ser deixada sem aviso.
 *
 * DOIS MODOS, pela largura medida em letras (`em` em consulta de mídia é a
 * letra que a pessoa escolheu no navegador). Com espaço (22em ou mais: 352 px
 * na letra 16), colunas iguais. Apertado (letra grande ou tela estreita),
 * colunas iguais deixavam "Ler QR" sem margem nenhuma e "Rondas" maior que a
 * própria coluna, enquanto "Mais" tinha sobra: aí cada destino fica do
 * tamanho do nome e a sobra é repartida por igual, sem diminuir a letra.
 *
 * UM DESTINO A MENOS quando nem assim os cinco nomes cabem com folga: abaixo
 * de 17em de largura (320 com a letra 20; 320, 360 e 390 com a letra 26) o
 * terceiro destino sai da barra. Ele continua no menu, a um toque em "Mais",
 * e o ponto de "por ler" dele passa para o "Mais".
 * "Ler QR" nunca sai: é a ação do meio. Com quatro lugares os nomes já cabem
 * nessas telas, então a barra de quem não lê QR fica como está.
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
  const aceso = hrefAceso(usePathname(), destinos);
  // As senhas geradas só aparecem uma vez: um toque aqui as perderia.
  const semSaida = useTrilha()?.semSaida;
  // Com o leitor, ele fica no meio: dois destinos antes, o resto depois.
  const antes = leQr ? destinos.slice(0, 2) : destinos;
  const depois = leQr ? destinos.slice(2) : [];
  // Com cinco lugares, o destino depois do "Ler QR" é o que sai no aperto.
  const saiNoAperto = leQr && destinos.length === 3 ? destinos[2] : undefined;
  const destino = (item: ItemDeMenu) => {
    const { href, rotulo, icone, porLer } = item;
    const Icone = icones[icone];
    return (
      <Link
        key={href}
        href={href}
        aria-current={href === aceso ? "page" : undefined}
        className={cn(DESTINO, item === saiNoAperto && "max-[17em]:hidden")}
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
          {!!porLer && <span className="sr-only">, {naoLidos(porLer)}</span>}
        </span>
      </Link>
    );
  };

  if (semSaida) return null;
  return (
    <nav
      aria-label="Atalhos"
      data-barra-de-baixo
      className="sticky bottom-0 z-10 flex shrink-0 items-center overflow-x-clip border-t border-borda bg-tela px-0.5 pb-[env(safe-area-inset-bottom)] min-[22em]:grid min-[22em]:auto-cols-fr min-[22em]:grid-flow-col min-[22em]:gap-1 min-[22em]:px-2 min-h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden"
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
        <span className="relative">
          <IconeDeMenu className="size-5" aria-hidden="true" />
          {!!saiNoAperto?.porLer && (
            // O destino que saiu da barra levaria o ponto de "por ler" junto,
            // e o aviso só seria visto abrindo o menu. Então o ponto vem
            // para o "Mais", só onde o destino saiu (abaixo de 17em): nunca
            // há dois pontos pelo mesmo aviso.
            <span className="absolute -top-0.5 -right-1 hidden size-2 rounded-full bg-avencer max-[17em]:block" />
          )}
        </span>
        <span>
          Mais
          {!!saiNoAperto?.porLer && (
            <span className="sr-only hidden max-[17em]:block">
              , {naoLidos(saiNoAperto.porLer)} em {saiNoAperto.rotulo}
            </span>
          )}
        </span>
      </button>
    </nav>
  );
}
