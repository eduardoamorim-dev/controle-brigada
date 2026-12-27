"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useOptimistic, useTransition } from "react";
import {
  type AbaDePredios,
  enderecoDePredios,
} from "@/modulos/predios/endereco";
import { Aba, Abas, ListaDeAbas, PainelDeAba } from "@/ui/abas";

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
  return (
    <Abas
      valor={aba}
      aoMudar={(v) =>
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
        })
      }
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
