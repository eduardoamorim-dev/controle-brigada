"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useLayoutEffect } from "react";
import { medirBarra } from "@/ui/barra-de-acoes";
import { cn } from "@/ui/cn";
import { useFecharRecado } from "@/ui/recado";

/**
 * No celular, a tela inteira: no alto só Sair, o código e onde se está; o que
 * se toca para seguir fica preso no pé. No computador, uma coluna estreita
 * dentro da moldura de sempre.
 */
export function Moldura({
  sair,
  codigo,
  passo,
  barra,
  pe,
  children,
}: {
  sair: string;
  codigo: string;
  passo?: string;
  barra?: ReactNode;
  pe: ReactNode;
  children: ReactNode;
}) {
  // O "salvo" do anterior não pode tapar os botões deste.
  const fecharRecado = useFecharRecado();
  useLayoutEffect(() => {
    fecharRecado();
  }, [fecharRecado]);

  // Ao esconder a página (o Next a guarda), o efeito se desfaz sozinho.
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    raiz.dataset.telaCheia = "1";
    return () => {
      delete raiz.dataset.telaCheia;
    };
  }, []);

  return (
    <div className="flex w-full max-w-[35rem] flex-col max-lg:min-h-dvh max-lg:px-pagina">
      <div className="flex min-h-14 items-center gap-2 pt-[env(safe-area-inset-top)] lg:pt-0">
        <Link
          href={sair}
          aria-label="Sair"
          className="-ml-3 flex size-toque shrink-0 items-center justify-center rounded-full hover:bg-fundo-recuo"
        >
          <X className="size-6" aria-hidden="true" />
        </Link>
        <p className="min-w-0 flex-1 text-corpo font-semibold wrap-anywhere">
          {codigo}
        </p>
        {passo && <p className="shrink-0 text-corpo">{passo}</p>}
      </div>
      {barra}
      <div className="min-w-0 flex-1 py-4">{children}</div>
      {/* Em tela baixa ou com letra muito grande o pé rola junto. */}
      <div
        ref={medirBarra}
        className={cn(
          "sticky bottom-0 z-10 grid grid-cols-1 gap-3 border-t border-linha bg-fundo pt-3",
          "pb-[calc(0.75rem+env(safe-area-inset-bottom))] [@media(max-height:34rem)]:static",
        )}
      >
        {pe}
      </div>
    </div>
  );
}
