"use client";

import { Menu as IconeDeMenu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog } from "radix-ui";
import { type ReactNode, useEffect } from "react";
import { useAbertoNaPagina } from "./aberto-na-pagina";
import { BotaoIcone } from "./botao-icone";

const SAIDA = { duration: 0.16 };

/**
 * Menu que entra pela esquerda nas telas estreitas. O Dialog do Radix prende
 * o foco, fecha com Esc e com toque fora, e devolve o foco ao botão.
 */
export function Gaveta({
  titulo,
  children,
}: {
  titulo: ReactNode;
  /** Recebe `fechar`, para a gaveta fechar ao escolher uma página. */
  children: (fechar: () => void) => ReactNode;
}) {
  const [aberta, setAberta] = useAbertoNaPagina();
  const fechar = () => setAberta(false);

  // Girou o aparelho ou alargou a janela: o menu lateral assume.
  useEffect(() => {
    const larga = window.matchMedia("(width >= 64rem)");
    const aoMudar = () => larga.matches && setAberta(false);
    larga.addEventListener("change", aoMudar);
    return () => larga.removeEventListener("change", aoMudar);
  }, [setAberta]);

  return (
    <Dialog.Root open={aberta} onOpenChange={setAberta}>
      <Dialog.Trigger asChild>
        <BotaoIcone aria-label="Abrir menu">
          <IconeDeMenu className="size-5" aria-hidden="true" />
        </BotaoIcone>
      </Dialog.Trigger>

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
            <Dialog.Content forceMount asChild aria-describedby={undefined}>
              <motion.div
                className="fixed inset-y-0 left-0 z-30 flex w-[min(20rem,100vw-3.5rem)] flex-col border-r border-linha bg-fundo-recuo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
                initial={{ x: "-100%", opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: "-100%", opacity: 0, transition: SAIDA }}
              >
                <div className="flex shrink-0 items-start gap-2 p-3">
                  <Dialog.Title asChild>
                    <div className="min-w-0 flex-1 self-center">{titulo}</div>
                  </Dialog.Title>
                  <Dialog.Close asChild>
                    <BotaoIcone aria-label="Fechar menu">
                      <X className="size-5" aria-hidden="true" />
                    </BotaoIcone>
                  </Dialog.Close>
                </div>
                {children(fechar)}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
