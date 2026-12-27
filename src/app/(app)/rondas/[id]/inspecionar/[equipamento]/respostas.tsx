"use client";

import type { Resposta } from "@/modulos/rondas/regras";
import { cn } from "@/ui/cn";
import { NA_TELA } from "./na-tela";

/**
 * As três respostas, sempre no mesmo lugar e na mesma ordem. Nenhuma vem
 * marcada, e nenhuma é o botão de ação: destacar uma induziria.
 */
export function Respostas({
  dada,
  aoResponder,
}: {
  dada?: Resposta;
  aoResponder: (resposta: Resposta) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {(Object.keys(NA_TELA) as Resposta[]).map((r) => {
        const { rotulo, icone: Icone, cor } = NA_TELA[r];
        const minha = dada === r;
        return (
          <button
            key={r}
            type="button"
            aria-pressed={minha}
            onClick={() => aoResponder(r)}
            className={cn(
              "flex min-h-16 select-none items-center gap-3 rounded-controle px-4 py-2 text-left text-leitura font-semibold",
              "motion-safe:transition-[scale] motion-safe:active:scale-[0.97]",
              minha ? "border-4" : "border-2",
              cor,
            )}
          >
            <Icone className="size-6 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{rotulo}</span>
            {minha && <span className="text-leitura">Sua resposta</span>}
          </button>
        );
      })}
    </div>
  );
}
