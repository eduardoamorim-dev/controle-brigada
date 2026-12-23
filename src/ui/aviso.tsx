"use client";

import { CircleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

/** Mensagem de erro de um formulário. Abre empurrando o conteúdo, sem pular. */
export function AvisoDeErro({ mensagem }: { mensagem?: string }) {
  return (
    <AnimatePresence initial={false}>
      {mensagem && (
        <motion.div
          key={mensagem}
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden"
        >
          <div className="flex items-start gap-2.5 rounded-controle bg-critico-suave px-3.5 py-3 text-sm text-critico">
            <CircleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
            <span>{mensagem}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
