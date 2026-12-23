"use client";

import { CircleCheck, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { BotaoIcone } from "./botao-icone";

const Contexto = createContext<(mensagem: string) => void>(() => {});

/** Mostra uma confirmação curta. Só confirma: erro e senha nunca vão aqui. */
export const useRecado = () => useContext(Contexto);

/**
 * Fica no layout, para o recado sobreviver à troca de página. Aparece acima da
 * barra presa dos formulários, para nunca cobrir Salvar e Cancelar.
 */
export function ProvedorDeRecado({ children }: { children: ReactNode }) {
  const [recado, setRecado] = useState<{ texto: string; vez: number } | null>(
    null,
  );
  const [parado, setParado] = useState(false);
  const mostrar = useCallback((texto: string) => {
    setParado(false);
    setRecado((r) => ({ texto, vez: (r?.vez ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!recado || parado) return;
    const espera = setTimeout(() => setRecado(null), 6000);
    return () => clearTimeout(espera);
  }, [recado, parado]);

  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <output className="pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center lg:right-auto lg:left-[calc(var(--spacing-lateral)+var(--margem-pagina))]">
        <AnimatePresence>
          {recado && (
            <motion.div
              key={recado.vez}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              onHoverStart={() => setParado(true)}
              onHoverEnd={() => setParado(false)}
              onFocus={() => setParado(true)}
              onBlur={() => setParado(false)}
              className="pointer-events-auto flex max-w-full items-center gap-2 rounded-cartao border border-linha bg-painel py-1 pr-1 pl-4 shadow-cartao"
            >
              <CircleCheck
                className="size-5 shrink-0 text-ok"
                aria-hidden="true"
              />
              <span className="min-w-0 text-corpo wrap-anywhere">
                {recado.texto}
              </span>
              <BotaoIcone aria-label="Fechar" onClick={() => setRecado(null)}>
                <X className="size-5" aria-hidden="true" />
              </BotaoIcone>
            </motion.div>
          )}
        </AnimatePresence>
      </output>
    </Contexto.Provider>
  );
}
