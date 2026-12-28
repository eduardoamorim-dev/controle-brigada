"use client";

import { Callout } from "@radix-ui/themes";
import { CircleAlert, CircleCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { proximaVez, type Vez } from "./vez-do-aviso";

/** Mensagem de erro de um formulário. Abre empurrando o conteúdo, sem pular. */
export function AvisoDeErro({
  mensagem,
  resposta,
}: {
  mensagem?: string;
  /**
   * O estado devolvido pela ação. Passe quando a mensagem fica na tela durante
   * o reenvio: sem isto, a mesma recusa de novo não é anunciada.
   */
  resposta?: unknown;
}) {
  const [antes, setVez] = useState<Vez>({ vez: 0 });
  const vista = proximaVez(antes, mensagem, resposta);
  if (vista !== antes) setVez(vista);

  return (
    <AnimatePresence initial={false}>
      {mensagem && (
        <motion.div
          key={vista.vez}
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden"
        >
          {/* O `Callout` do Radix Themes, com o texto na letra de leitura. */}
          <Callout.Root color="red" size="2" variant="soft">
            <Callout.Icon>
              <CircleAlert className="size-5" aria-hidden="true" />
            </Callout.Icon>
            <Callout.Text size="3" className="min-w-0 wrap-anywhere">
              {mensagem}
            </Callout.Text>
          </Callout.Root>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Confirmação de algo que foi feito. É anunciada sem interromper. */
export function AvisoDeSucesso({
  mensagem,
  ref,
}: {
  mensagem?: string;
  /** Para a tela levar o foco ao aviso depois de um envio. */
  ref?: React.Ref<HTMLOutputElement>;
}) {
  // A região fica sempre no HTML: leitor de tela só anuncia o que muda
  // dentro de uma região que já existia.
  return (
    <output
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      className="block rounded-controle empty:absolute"
    >
      <AnimatePresence initial={false}>
        {mensagem && (
          <motion.div
            key={mensagem}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <Callout.Root color="green" size="2" variant="soft">
              <Callout.Icon>
                <CircleCheck className="size-5" aria-hidden="true" />
              </Callout.Icon>
              <Callout.Text size="3" className="min-w-0 wrap-anywhere">
                {mensagem}
              </Callout.Text>
            </Callout.Root>
          </motion.div>
        )}
      </AnimatePresence>
    </output>
  );
}
