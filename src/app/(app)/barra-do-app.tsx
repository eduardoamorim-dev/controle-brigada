"use client";

// A barra de cima da área logada: uma só, do sistema, e não de cada página.
// Traz o botão do menu, o caminho e os alertas; o título e as ações ficam na
// linha de título, no conteúdo (src/ui/cabecalho-da-pagina.tsx).

import { ArrowLeft, Bell, SunMoon } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { acimaDe } from "@/ui/acima-de";
import { alternarTema } from "@/ui/alternar-tema";
import { BotaoDoMenu, type Nivel, useTrilha } from "@/ui/menu-do-app";
import { naAbaVencimentos } from "./painel/_vencimentos/endereco";

// As telas com item no menu. Serve só à espera e às telas sem cabeçalho:
// quem sabe o que a pessoa vê é o servidor.
const PRINCIPAIS = [
  "/painel",
  "/equipamentos",
  "/rondas",
  "/nao-conformidades",
  "/treinamentos",
  "/atas",
  "/mural",
  "/pessoas",
  "/perfil",
  "/predios",
  "/relatorios",
  "/configuracoes",
];

/** O ☰ ou o ←, e o nível de cima no caminho. */
function Caminho() {
  const caminho = usePathname();
  const trilha = useTrilha();
  // Sem a página dizer (ainda carregando, ou tela sem cabeçalho), o endereço
  // diz: um nível acima.
  const acima: Nivel | undefined = trilha
    ? trilha.acima
    : PRINCIPAIS.includes(caminho)
      ? undefined
      : { href: acimaDe(caminho), rotulo: "" };
  // Sair da tela das senhas perde o que está nela.
  // Abaixo de 1024 não há ☰: a gaveta seria uma saída. O
  // `hidden` vai na volta, porque o do próprio botão perde para o desenho dele.
  if (trilha?.semSaida) {
    return (
      <div className="max-lg:hidden">
        <BotaoDoMenu />
      </div>
    );
  }
  if (!acima) return <BotaoDoMenu />;
  return (
    <>
      {/* Entre 768 e 1023 o caminho toma o lugar do ←: o ☰ vem antes. */}
      <BotaoDoMenu className="max-md:hidden" />
      <Link
        href={acima.href}
        onNavigate={acima.aoNavegar}
        aria-label={acima.rotulo ? `Voltar para ${acima.rotulo}` : "Voltar"}
        className="-ml-3 flex size-toque shrink-0 items-center justify-center rounded-controle hover:bg-recuado md:hidden"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </Link>
      {acima.rotulo && (
        <nav
          aria-label="Caminho"
          className="flex min-w-0 items-center gap-2 max-md:hidden"
        >
          <Link
            href={acima.href}
            onNavigate={acima.aoNavegar}
            className="min-w-0 truncate rounded-controle py-2 text-leitura text-apoio hover:text-tinta"
          >
            {acima.rotulo}
          </Link>
        </nav>
      )}
    </>
  );
}

// Controle da barra: 48 onde se toca, 36 no computador; no computador o
// fundo é a casca, e o hover é a tinta a 5%.
const CONTROLE =
  "relative flex h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-controle text-apoio hover:bg-tinta/5 hover:text-tinta lg:h-9 lg:min-w-9";

/**
 * Os alertas: abre a aba Vencimentos do Início. O número, quando vier, entra
 * ao lado do ícone, até "99+"; sem ele, só o ícone.
 */
export function Sino({ quantos }: { quantos?: number | null }) {
  const caminho = usePathname();
  const busca = useSearchParams();
  const aqui = caminho === "/painel" && busca.get("aba") === "vencimentos";
  return (
    <Link
      href={naAbaVencimentos()}
      aria-label={quantos ? `Alertas, ${quantos} para ver` : "Alertas"}
      title="Alertas"
      aria-current={aqui ? "page" : undefined}
      className={`${CONTROLE} aria-[current=page]:text-tinta`}
    >
      <Bell className="size-5" aria-hidden="true" />
      {!!quantos && (
        <span className="rounded-2xl bg-avencer-fundo px-2 text-leitura font-medium tabular-nums text-avencer">
          {quantos > 99 ? "99+" : quantos}
        </span>
      )}
      {/* O traço do item atual do menu, deitado, na base da barra. */}
      {aqui && (
        <span
          aria-hidden="true"
          className="absolute -bottom-2 h-0.5 w-5 rounded-full bg-tinta lg:-bottom-2.5"
        />
      )}
    </Link>
  );
}

/**
 * A primeira parada do teclado: passa por cima do menu e da barra. Leva o foco
 * sem mudar o endereço: um "#conteudo" nele conta como navegação, e a tela das
 * senhas perguntaria se é para sair.
 */
export function PularParaOConteudo() {
  return (
    // biome-ignore lint/a11y/useValidAnchor: é um link para o conteúdo; só não muda o endereço
    <a
      href="#conteudo"
      onClick={(e) => {
        e.preventDefault();
        document.getElementById("conteudo")?.focus();
      }}
      className="fixed top-2 left-2 z-40 -translate-y-24 rounded-controle bg-principal px-4 py-2 text-leitura font-medium text-sobre-principal focus:translate-y-0 print:hidden"
    >
      Pular para o conteúdo
    </a>
  );
}

/** Nas senhas geradas não se oferece saída nenhuma. */
function Utilidades({ children }: { children: ReactNode }) {
  return useTrilha()?.semSaida ? null : children;
}

export function BarraDoApp({
  children,
  conta,
}: {
  children: ReactNode;
  /** Abaixo de 1024, onde não há o pé do menu lateral. */
  conta: ReactNode;
}) {
  return (
    <div
      data-barra-do-app
      // No computador a barra e o menu lateral são uma superfície só, sem
      // linha: só o painel tem contorno. A margem da direita soma os 8 de fora
      // dele.
      className="flex min-h-[calc(var(--altura-barra)+1px+env(safe-area-inset-top))] items-center gap-2 border-b border-borda bg-tela px-pagina pt-[env(safe-area-inset-top)] print:hidden lg:border-b-0 lg:bg-casca lg:pt-[calc(env(safe-area-inset-top)+1px)] lg:pr-[calc(var(--margem-pagina)+0.5rem+1px)] lg:pl-[calc(var(--margem-pagina)+1px)] [@media(height>=34rem)_and_(width>=20rem)]:sticky [@media(height>=34rem)_and_(width>=20rem)]:top-0 [@media(height>=34rem)_and_(width>=20rem)]:z-20"
    >
      {/* `usePathname` suspende em rota com parâmetro. */}
      <Suspense fallback={<span className="-ml-3 size-toque lg:hidden" />}>
        <Caminho />
      </Suspense>
      {/* No computador o ícone do sino acaba na borda dos botões da página. */}
      <div className="ml-auto flex shrink-0 items-center gap-2 lg:-mr-2">
        <button
          type="button"
          aria-label="Alternar tema"
          title="Alternar tema"
          className={`${CONTROLE} max-lg:hidden`}
          onClick={alternarTema}
        >
          <SunMoon className="size-5" aria-hidden="true" />
        </button>
        <Utilidades>
          {children}
          <span className="contents lg:hidden">{conta}</span>
        </Utilidades>
      </div>
    </div>
  );
}
