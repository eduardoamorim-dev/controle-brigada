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
              "flex min-h-[4.25rem] select-none items-center gap-3 rounded-controle px-4 py-2 text-left text-leitura font-semibold",
              "motion-safe:transition-[scale] motion-safe:active:scale-[0.97]",
              // Marcar não muda o tamanho, para os botões não fugirem do
              // dedo: a borda grossa sai do respiro, e a altura mínima já
              // cabe "Sua resposta" na linha de baixo (tela estreita).
              minha
                ? "border-4 px-[calc(1rem-2px)] py-[calc(0.5rem-2px)]"
                : "border-2",
              cor,
            )}
          >
            <Icone className="size-6 shrink-0" aria-hidden="true" />
            {/* Sem largura para os dois, "Sua resposta" desce, em vez de
                quebrar a palavra da resposta. */}
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
              <span>{rotulo}</span>
              {minha && <span className="text-leitura">Sua resposta</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
