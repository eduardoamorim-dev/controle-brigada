"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useOptimistic, useTransition } from "react";
import {
  type AbaDePredios,
  enderecoDePredios,
} from "@/modulos/predios/endereco";
import { Aba, Abas, ListaDeAbas, PainelDeAba } from "@/ui/abas";

// "Prédios" e as outras duas são telas diferentes: na troca entre elas a
// fileira é refeita, e a aba que tinha o foco deixa de existir. Aqui fica para
// onde a pessoa foi, para a fileira nova pegar o foco de volta.
let focoNaAba: AbaDePredios | undefined;

/** As três abas da lista, só para quem vê a regularização em algum lugar. */
export function AbasDePredios({
  aba: doEndereco,
  predio = null,
  children,
}: {
  aba: AbaDePredios;
  /** O filtro de prédio acompanha a troca entre Documentos e Processos. */
  predio?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [indo, transicao] = useTransition();
  // A marca troca no clique; a lista chega em seguida.
  const [aba, verAba] = useOptimistic(doEndereco);
  useEffect(() => {
    if (focoNaAba !== doEndereco) return;
    focoNaAba = undefined;
    // Só se o foco se perdeu: quem já foi para outro lugar fica onde está.
    if (document.activeElement !== document.body) return;
    document
      .querySelector<HTMLElement>(
        "[aria-label='Partes de Prédios'] [role=tab][data-state=active]",
      )
      ?.focus();
  }, [doEndereco]);
  return (
    <Abas
      valor={aba}
      aoMudar={(v) => {
        focoNaAba = document.activeElement?.closest("[role=tablist]")
          ? (v as AbaDePredios)
          : undefined;
        transicao(() => {
          verAba(v as AbaDePredios);
          router.push(
            enderecoDePredios({
              aba: v as AbaDePredios,
              edificacaoId: predio,
            }),
            {
              scroll: false,
            },
          );
        });
      }}
    >
      <ListaDeAbas rotulo="Partes de Prédios">
        <Aba valor="predios">Prédios</Aba>
        <Aba valor="documentos">Documentos</Aba>
        <Aba valor="processos">Processos</Aba>
      </ListaDeAbas>
      <PainelDeAba valor={aba}>
        <div aria-busy={indo || undefined} className="flex flex-col gap-4">
          {aba === doEndereco ? (
            children
          ) : (
            <output className="text-apoio">Carregando…</output>
          )}
        </div>
      </PainelDeAba>
    </Abas>
  );
}
