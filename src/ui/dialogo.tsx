"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertDialog, Dialog } from "radix-ui";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

const JANELA_ABERTA =
  "[role=dialog][data-state=open], [role=alertdialog][data-state=open]";

/**
 * Janela por cima da página: no centro no computador, folha presa embaixo no
 * celular. `alerta` é para confirmação: não fecha com toque fora.
 */
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  texto,
  alerta = false,
  devolverFocoA,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  texto?: string;
  alerta?: boolean;
  /** Quem abriu, quando não dá para descobrir sozinho (item de menu). */
  devolverFocoA?: HTMLElement | null;
  children: ReactNode;
}) {
  const P = alerta ? AlertDialog : Dialog;
  const origem = useRef<HTMLElement | null>(null);

  // Layout: roda antes de o Radix levar o foco para dentro da janela.
  useLayoutEffect(() => {
    if (aberto) origem.current = document.activeElement as HTMLElement | null;
  }, [aberto]);

  // O botão que envia desabilita ou some (a senha gerada toma o lugar dele) e
  // o foco cairia atrás da janela. Sem dependências: confere a cada desenho.
  const janela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const foco = document.activeElement;
    if (aberto && (foco === document.body || foco?.matches(":disabled"))) {
      janela.current?.focus();
    }
  });

  const celular =
    typeof window !== "undefined" &&
    window.matchMedia("(width < 48rem)").matches;
  const fora = celular ? { y: "100%" } : { y: 8, opacity: 0 };

  return (
    <P.Root open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <AnimatePresence>
        {aberto && (
          <P.Portal forceMount>
            <P.Overlay forceMount asChild>
              <motion.div
                className="fixed inset-0 z-40 bg-veu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.16 } }}
              />
            </P.Overlay>
            <P.Content
              forceMount
              asChild
              {...(texto ? {} : { "aria-describedby": undefined })}
              // O AlertDialog só foca um AlertDialog.Cancel, que não usamos:
              // sem isto o foco fica atrás da janela. Vai para a janela, e
              // não para um botão: um Enter a mais não confirma nada.
              onOpenAutoFocus={
                alerta
                  ? (e) => {
                      e.preventDefault();
                      (e.currentTarget as HTMLElement).focus();
                    }
                  : undefined
              }
              onCloseAutoFocus={(e) => {
                // Outra janela tomou o lugar desta (a confirmação dentro de
                // Mudar cargo): devolver o foco o levaria para trás dela.
                if (document.querySelector(JANELA_ABERTA)) {
                  e.preventDefault();
                  return;
                }
                const alvo = devolverFocoA ?? origem.current;
                if (alvo?.isConnected) {
                  e.preventDefault();
                  alvo.focus();
                }
              }}
            >
              <motion.div
                ref={janela}
                className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col gap-4 overflow-y-auto rounded-t-cartao border border-linha bg-painel p-cartao pb-[calc(var(--recuo-cartao)+env(safe-area-inset-bottom))] shadow-cartao md:inset-0 md:m-auto md:h-fit md:max-w-[28rem] md:rounded-cartao"
                initial={fora}
                animate={{ y: 0, opacity: 1 }}
                exit={{ ...fora, transition: { duration: 0.16 } }}
              >
                <div className="wrap-anywhere">
                  <P.Title className="text-subtitulo">{titulo}</P.Title>
                  {texto && (
                    <P.Description className="mt-2 text-corpo text-texto-suave">
                      {texto}
                    </P.Description>
                  )}
                </div>
                {children}
              </motion.div>
            </P.Content>
          </P.Portal>
        )}
      </AnimatePresence>
    </P.Root>
  );
}

/** Botões do diálogo: largura toda, o primário em cima. */
export function BotoesDoDialogo({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3">{children}</div>;
}
