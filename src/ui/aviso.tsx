"use client";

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
          <div className="flex items-start gap-2 rounded-controle bg-critico-suave px-3 py-3 text-corpo text-critico">
            <CircleAlert
              className="mt-0.5 size-5 shrink-0"
              aria-hidden="true"
            />
            <span className="min-w-0 wrap-anywhere">{mensagem}</span>
          </div>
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
            <div className="flex items-start gap-2 rounded-controle bg-ok-suave px-3 py-3 text-corpo text-ok">
              <CircleCheck
                className="mt-0.5 size-5 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0 wrap-anywhere">{mensagem}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </output>
  );
}
