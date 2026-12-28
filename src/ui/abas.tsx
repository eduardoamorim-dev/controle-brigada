"use client";

import { Tabs } from "radix-ui";
import type { ReactNode } from "react";

/** Abas sobre o Tabs do Radix. Entre a lista de abas e o conteúdo: 16. */
export function Abas({
  inicial,
  valor,
  aoMudar,
  soAoEscolher = false,
  children,
}: {
  inicial?: string;
  /** Com `valor` e `aoMudar`, a aba é um filtro que a tela guarda. */
  valor?: string;
  aoMudar?: (valor: string) => void;
  /**
   * A aba só troca com toque, Enter ou espaço, e não por receber o foco: para
   * quando a troca pode ser recusada e o foco volta à aba tocada.
   */
  soAoEscolher?: boolean;
  children: ReactNode;
}) {
  return (
    <Tabs.Root
      defaultValue={inicial}
      value={valor}
      onValueChange={aoMudar}
      activationMode={soAoEscolher ? "manual" : "automatic"}
      className="flex flex-col gap-4"
    >
      {children}
    </Tabs.Root>
  );
}

/**
 * A caixa das abas: 36 de altura (52 no celular, onde a aba é alvo de
 * toque), fundo recuado, e a aba ativa em relevo dentro dela.
 */
export function ListaDeAbas({
  rotulo,
  children,
}: {
  /** O que as abas separam, para quem não vê. */
  rotulo: string;
  children: ReactNode;
}) {
  return (
    <Tabs.List
      aria-label={rotulo}
      data-abas
      // Abas que não cabem rolam de lado dentro da caixa: a página nunca
      // rola de lado. O recuo de 3 é o da receita de componentes.
      className="inline-flex h-9 w-fit max-w-full items-center overflow-x-auto rounded-controle bg-recuado p-[3px] text-apoio [scrollbar-width:none] max-md:h-13 [&>*]:shrink-0"
    >
      {children}
    </Tabs.List>
  );
}

export function Aba({
  valor,
  conta,
  children,
}: {
  valor: string;
  /** Quantos itens há na aba; aparece ao lado do nome. */
  conta?: number;
  children: ReactNode;
}) {
  return (
    <Tabs.Trigger
      value={valor}
      // A borda da aba ativa tem 3:1 contra a caixa: sem ela, só o fundo um
      // pouco mais claro diria qual aba está aberta.
      className="inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-colors hover:text-tinta disabled:pointer-events-none disabled:opacity-50 data-[state=active]:border-borda-controle data-[state=active]:bg-tela data-[state=active]:text-tinta"
    >
      {children}
      {conta === undefined ? null : (
        <span className="tabular-nums text-discreto">{conta}</span>
      )}
    </Tabs.Trigger>
  );
}

export function PainelDeAba({
  valor,
  children,
}: {
  valor: string;
  children: ReactNode;
}) {
  return (
    <Tabs.Content
      value={valor}
      className="flex flex-col gap-4 data-[state=inactive]:hidden md:gap-6"
    >
      {children}
    </Tabs.Content>
  );
}
