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
          // 16 px, a medida da receita de componentes, com borda de 1 px e
          // 3:1; a linha inteira é o alvo de toque. A margem de cima centra
          // a caixa na primeira linha do texto.
          className="mt-1 flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-borda-controle bg-tela data-[state=checked]:border-tinta data-[state=checked]:bg-tinta data-[state=checked]:text-tela disabled:opacity-50"
        >
          <Checkbox.Indicator>
            <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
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
        <span className="min-w-0 text-leitura wrap-anywhere">{rotulo}</span>
      </label>
      {temTexto && (
        <div
          id={`${id}-texto`}
          className="-mt-2 pb-2 pl-7 text-leitura wrap-anywhere"
        >
          {ajuda}
          {motivo && <p className="text-apoio">{motivo}</p>}
        </div>
      )}
    </div>
  );
}
