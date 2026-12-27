"use client";

import { type ComponentProps, useState } from "react";
import { type Aberta, JanelaDoDocumento } from "../../regularizacao/janela";
import { TabelaDeProcessos } from "./processos";

/** A tabela de processos com a janela de "Registrar o documento". */
export function PainelDeProcessos(
  props: Omit<ComponentProps<typeof TabelaDeProcessos>, "aoRegistrarDocumento">,
) {
  const [janela, setJanela] = useState<Aberta>();
  return (
    <>
      <TabelaDeProcessos
        {...props}
        aoRegistrarDocumento={(p, foco) =>
          setJanela({
            o: "registrar",
            foco: foco as HTMLElement,
            edificacaoId: p.edificacaoId,
            // As chaves dos tipos de processo são as dos documentos.
            processo: { id: p.id, tipo: p.tipo },
          })
        }
      />
      {janela && (
        <JanelaDoDocumento
          aberta={janela}
          documento={undefined}
          ondeGerir={props.ondeGerir}
          hoje={props.hoje}
          aoFechar={() => setJanela(undefined)}
        />
      )}
    </>
  );
}
