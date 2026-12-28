"use client";

import { Checkbox } from "@radix-ui/themes";
import { type ReactNode, useId } from "react";

/**
 * Caixa de marcar com a linha toda clicável. Não envia nada sozinha: o
 * formulário monta os campos a partir do estado, senão a caixa travada (que o
 * navegador não envia) sumiria do cargo. A caixa é a `Checkbox` do Radix
 * Themes (desenho de 20 px); o alvo de toque é a linha do rótulo, de 48.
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
        <Checkbox
          id={id}
          size="3"
          highContrast
          checked={marcada}
          disabled={travada}
          onCheckedChange={(v) => aoMudar(v === true)}
          aria-describedby={temTexto ? `${id}-texto` : undefined}
          // Centra a caixa de 20 na primeira linha do texto (24).
          className="mt-0.5 shrink-0"
        />
        <span className="min-w-0 text-leitura wrap-anywhere">{rotulo}</span>
      </label>
      {temTexto && (
        <div
          id={`${id}-texto`}
          className="-mt-2 pb-2 pl-8 text-leitura wrap-anywhere"
        >
          {ajuda}
          {motivo && <p className="text-apoio">{motivo}</p>}
        </div>
      )}
    </div>
  );
}
