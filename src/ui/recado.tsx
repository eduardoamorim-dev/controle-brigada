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

type Acoes = AcaoDoRecado | AcaoDoRecado[];

const Contexto = createContext<(mensagem: string, acao?: Acoes) => void>(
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
    acoes: AcaoDoRecado[];
    vez: number;
  } | null>(null);
  const [parado, setParado] = useState(false);
  const mostrar = useCallback((texto: string, acao?: Acoes) => {
    setParado(false);
    const acoes = acao ? [acao].flat() : [];
    setRecado((r) => ({ texto, acoes, vez: (r?.vez ?? 0) + 1 }));
  }, []);

  const fechar = useCallback(() => setRecado(null), []);

  useEffect(() => {
    if (!recado || parado) return;
    // Com um botão, dá mais tempo para chegar até ele.
    const espera = setTimeout(
      () => setRecado(null),
      recado.acoes.length > 0 ? 12_000 : 6000,
    );
    return () => clearTimeout(espera);
  }, [recado, parado]);

  return (
    <Contexto.Provider value={mostrar}>
      <Fechar.Provider value={fechar}>{children}</Fechar.Provider>
      <output className="pointer-events-none fixed inset-x-4 bottom-[max(calc(5.5rem+env(safe-area-inset-bottom)),calc(var(--barra-de-acoes,0px)+0.5rem))] z-30 flex justify-center lg:right-auto lg:left-[calc(var(--spacing-lateral)+var(--margem-pagina))]">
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
              className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-cartao border border-linha bg-painel py-1 pr-1 pl-4 shadow-cartao"
            >
              <CircleCheck
                className="size-5 shrink-0 text-ok"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 text-corpo wrap-anywhere">
                {recado.texto}
              </span>
              {/* Com dois botões, eles descem: ao lado, espremeriam o texto. */}
              {recado.acoes.length > 0 && (
                <div
                  className={
                    recado.acoes.length > 1
                      ? "order-last flex w-full flex-wrap"
                      : "flex"
                  }
                >
                  {recado.acoes.map((a) => (
                    <Botao
                      key={a.rotulo}
                      variante="discreto"
                      onClick={() => {
                        a.fazer();
                        setRecado(null);
                      }}
                    >
                      {a.rotulo}
                    </Botao>
                  ))}
                </div>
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
