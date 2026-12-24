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
import { Botao } from "./botao";
import { BotaoIcone } from "./botao-icone";

export type AcaoDoRecado = { rotulo: string; fazer: () => void };

const Contexto = createContext<(mensagem: string, acao?: AcaoDoRecado) => void>(
  () => {},
);

const Fechar = createContext<() => void>(() => {});

/** Para as telas cheias, em que o recado cobriria os botões do pé. */
export const useFecharRecado = () => useContext(Fechar);

/** Mostra uma confirmação curta. Só confirma: erro e senha nunca vão aqui. */
export const useRecado = () => useContext(Contexto);

/**
 * Fica no layout, para o recado sobreviver à troca de página. Aparece acima da
 * barra presa dos formulários, para nunca cobrir Salvar e Cancelar.
 */
export function ProvedorDeRecado({ children }: { children: ReactNode }) {
  const [recado, setRecado] = useState<{
    texto: string;
    acao?: AcaoDoRecado;
    vez: number;
  } | null>(null);
  const [parado, setParado] = useState(false);
  const mostrar = useCallback((texto: string, acao?: AcaoDoRecado) => {
    setParado(false);
    setRecado((r) => ({ texto, acao, vez: (r?.vez ?? 0) + 1 }));
  }, []);

  const fechar = useCallback(() => setRecado(null), []);

  useEffect(() => {
    if (!recado || parado) return;
    // Com um botão, dá mais tempo para chegar até ele.
    const espera = setTimeout(
      () => setRecado(null),
      recado.acao ? 12_000 : 6000,
    );
    return () => clearTimeout(espera);
  }, [recado, parado]);

  return (
    <Contexto.Provider value={mostrar}>
      <Fechar.Provider value={fechar}>{children}</Fechar.Provider>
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
              {recado.acao && (
                <Botao
                  variante="discreto"
                  onClick={() => {
                    recado.acao?.fazer();
                    setRecado(null);
                  }}
                >
                  {recado.acao.rotulo}
                </Botao>
              )}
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
