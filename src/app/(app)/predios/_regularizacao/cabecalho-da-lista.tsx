"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { type Aberta, JanelaDoDocumento } from "../../regularizacao/janela";
import { JanelaDoProcesso } from "./janelas-do-processo";

/** O cabeçalho das abas Documentos e Processos, com o botão de cada uma. */
export function CabecalhoDaLista({
  aba,
  ondeGerir,
  predioFiltrado,
  hoje,
}: {
  aba: "documentos" | "processos";
  ondeGerir: { id: string; nome: string }[];
  /** Com o filtro num prédio em que a pessoa cuida, a janela já vem com ele. */
  predioFiltrado: string;
  hoje: Data;
}) {
  const [documento, setDocumento] = useState<Aberta>();
  const [processo, setProcesso] = useState<{ foco: HTMLElement | null }>();
  const inicial = ondeGerir.some((e) => e.id === predioFiltrado)
    ? predioFiltrado
    : undefined;
  return (
    <>
      <CabecalhoDaPagina
        titulo="Prédios"
        primario={
          ondeGerir.length > 0 && {
            rotulo:
              aba === "documentos" ? "Registrar documento" : "Abrir processo",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            fazer: (foco) => {
              if (aba === "processos") return setProcesso({ foco });
              setDocumento({
                o: "registrar",
                foco: foco as HTMLElement,
                edificacaoId: inicial,
              });
            },
          }
        }
      />
      {documento && (
        <JanelaDoDocumento
          aberta={documento}
          documento={undefined}
          ondeGerir={ondeGerir}
          hoje={hoje}
          aoFechar={() => setDocumento(undefined)}
        />
      )}
      {processo && (
        <JanelaDoProcesso
          processo={undefined}
          ondeGerir={ondeGerir}
          edificacaoInicial={inicial ?? ""}
          hoje={hoje}
          foco={processo.foco}
          aoFechar={() => setProcesso(undefined)}
        />
      )}
    </>
  );
}
