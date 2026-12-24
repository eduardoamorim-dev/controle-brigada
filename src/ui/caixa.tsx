"use client";

import { motion } from "motion/react";
import { Checkbox } from "radix-ui";
import { type ReactNode, useId } from "react";

/**
 * Caixa de marcar com a linha toda clicável. Não envia nada sozinha: o
 * formulário monta os campos a partir do estado, senão a caixa travada (que o
 * navegador não envia) sumiria do cargo.
 */
export function Caixa({
  marcada,
  aoMudar,
  rotulo,
  ajuda,
  motivo,
  travada = false,
}: {
  marcada: boolean;
  aoMudar: (marcada: boolean) => void;
  rotulo: string;
  ajuda?: ReactNode;
  /** Por que está travada. */
  motivo?: string;
  travada?: boolean;
}) {
  const id = useId();
  const temTexto = Boolean(ajuda || motivo);

  return (
    <div>
      <label
        htmlFor={id}
        className="flex min-h-toque items-start gap-3 py-3 has-disabled:cursor-not-allowed"
      >
        <Checkbox.Root
          id={id}
          checked={marcada}
          disabled={travada}
          onCheckedChange={(v) => aoMudar(v === true)}
          aria-describedby={temTexto ? `${id}-texto` : undefined}
          className="flex size-6 shrink-0 items-center justify-center rounded-md border-2 border-texto-suave data-[state=checked]:border-texto data-[state=checked]:bg-texto data-[state=checked]:text-fundo disabled:opacity-60"
        >
          <Checkbox.Indicator>
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
              <motion.path
                d="M5 12.5l4.5 4.5L19 7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.12 }}
              />
            </svg>
          </Checkbox.Indicator>
        </Checkbox.Root>
        <span className="min-w-0 text-corpo wrap-anywhere">{rotulo}</span>
      </label>
      {temTexto && (
        <div
          id={`${id}-texto`}
          className="-mt-2 pb-2 pl-9 text-corpo wrap-anywhere"
        >
          {ajuda}
          {motivo && <p className="text-texto-suave">{motivo}</p>}
        </div>
      )}
    </div>
  );
}
