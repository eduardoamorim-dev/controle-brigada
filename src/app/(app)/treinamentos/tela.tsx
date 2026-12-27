"use client";

// O cabeçalho, as duas abas de página e a janela dos tipos. O miolo de cada
// aba é desenhado no servidor e chega pronto.

import { Plus, Tags } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useOptimistic, useTransition } from "react";
import {
  type EstadoDeTreinamentos,
  enderecoDeTreinamentos,
  lerEstadoDeTreinamentos,
} from "@/modulos/treinamentos/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import {
  parametrosDaqui,
  useJanelaNoEndereco,
} from "../predios/janela-no-endereco";
import { JanelaDosTipos, type Tipo } from "./janela-dos-tipos";

export function TelaDeTreinamentos({
  estado,
  podeCriar,
  editaTipos,
  tiposParaEditar,
  children,
}: {
  estado: EstadoDeTreinamentos;
  podeCriar: boolean;
  /** Cuida dos tipos, que são da empresa inteira. */
  editaTipos: boolean;
  /** Os tipos só são lidos na aba Turmas, onde a janela abre. */
  tiposParaEditar: Tipo[] | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [indo, transicao] = useTransition();
  // A aba troca na hora do clique; o conteúdo chega logo depois.
  const [aba, verAba] = useOptimistic(estado.aba ?? "turmas");
  const janela = useJanelaNoEndereco<true>({
    doEndereco: estado.tipos ? true : null,
    ler: () => (lerEstadoDeTreinamentos(parametrosDaqui()).tipos ? true : null),
    endereco: (tipos) =>
      enderecoDeTreinamentos({
        ...lerEstadoDeTreinamentos(parametrosDaqui()),
        tipos: tipos === true,
      }),
  });

  return (
    <>
      <CabecalhoDaPagina
        titulo="Treinamentos"
        primario={
          podeCriar
            ? {
                rotulo: "Novo treinamento",
                href: "/treinamentos/novo",
                icone: <Plus aria-hidden="true" />,
                cria: true,
              }
            : undefined
        }
        mais={
          editaTipos
            ? [
                {
                  rotulo: "Tipos de treinamento",
                  icone: <Tags aria-hidden="true" />,
                  fazer: (foco) =>
                    estado.aba === "vencimentos"
                      ? router.push(enderecoDeTreinamentos({ tipos: true }))
                      : janela.abrir(true, foco),
                },
              ]
            : []
        }
      />
      <div className="mt-4 flex flex-col gap-4" aria-busy={indo || undefined}>
        <Abas
          valor={aba}
          aoMudar={(nova) =>
            transicao(() => {
              verAba(nova as "turmas" | "vencimentos");
              router.push(
                enderecoDeTreinamentos({
                  aba: nova === "vencimentos" ? "vencimentos" : null,
                }),
                { scroll: false },
              );
            })
          }
        >
          <ListaDeAbas rotulo="Partes dos treinamentos">
            <Aba valor="turmas">Turmas</Aba>
            <Aba valor="vencimentos">Vencimentos</Aba>
          </ListaDeAbas>
        </Abas>
        {children}
      </div>
      {janela.valor && tiposParaEditar && (
        <JanelaDosTipos
          tipos={tiposParaEditar}
          foco={janela.foco}
          aoFechar={janela.fechar}
        />
      )}
    </>
  );
}
