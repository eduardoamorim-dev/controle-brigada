"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog } from "radix-ui";
import { type ReactNode, type RefObject, useEffect } from "react";
import { BotaoIcone } from "./botao-icone";

const SAIDA = { duration: 0.16 };

/** O ☰ da página à vista; o Next guarda escondidas as anteriores. */
export const botaoAVista = () =>
  [...document.querySelectorAll<HTMLElement>("[data-botao-menu]")].find(
    (b) => b.getClientRects().length > 0,
  );

/**
 * Menu que entra pela esquerda nas telas estreitas. O Dialog do Radix prende
 * o foco e fecha com Esc e com toque fora. Quem abre é o ☰ de cada página,
 * por isso o foco de volta é devolvido aqui.
 */
export function Gaveta({
  aberta,
  aoMudar,
  focoAoFechar,
  titulo,
  children,
}: {
  aberta: boolean;
  aoMudar: (aberta: boolean) => void;
  focoAoFechar: RefObject<HTMLElement | null>;
  titulo: ReactNode;
  children: ReactNode;
}) {
  // Girou o aparelho ou alargou a janela: o menu lateral assume.
  useEffect(() => {
    const larga = window.matchMedia("(width >= 64rem)");
    const mudou = () => larga.matches && aoMudar(false);
    larga.addEventListener("change", mudou);
    return () => larga.removeEventListener("change", mudou);
  }, [aoMudar]);

  return (
    <Dialog.Root open={aberta} onOpenChange={aoMudar}>
      {/* forceMount: quem tira da tela é o motion, depois da saída. */}
      <AnimatePresence>
        {aberta && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay forceMount asChild>
              <motion.div
                className="fixed inset-0 z-30 bg-veu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: SAIDA }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              forceMount
              asChild
              aria-describedby={undefined}
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                // O Next guarda escondidas as páginas anteriores, cada uma
                // com o seu ☰: depois de navegar, vale o da página à vista.
                const origem = focoAoFechar.current;
                const alvo = origem?.getClientRects().length
                  ? origem
                  : botaoAVista();
                alvo?.focus();
              }}
            >
              <motion.div
                // Painel solto, com 8 de margem em volta.
                className="fixed top-[calc(0.5rem+env(safe-area-inset-top))] bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-[calc(0.5rem+env(safe-area-inset-left))] z-30 flex w-[min(20rem,100vw-4rem)] flex-col overflow-hidden rounded-xl border border-borda bg-tela"
                initial={{ x: "-100%", opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: "-100%", opacity: 0, transition: SAIDA }}
              >
                <div className="flex min-h-16 shrink-0 items-center gap-2 px-4">
                  <Dialog.Title asChild>
                    <div className="min-w-0 flex-1">{titulo}</div>
                  </Dialog.Title>
                  <Dialog.Close asChild>
                    <BotaoIcone aria-label="Fechar menu" className="size-toque">
                      <X className="size-5" aria-hidden="true" />
                    </BotaoIcone>
                  </Dialog.Close>
                </div>
                {children}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
