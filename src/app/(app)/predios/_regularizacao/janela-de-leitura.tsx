import type { Data } from "@/modulos/equipamentos/regras";
import type { DocumentoNaLista } from "@/modulos/regularizacao/consulta";
import {
  nomeDoDocumento,
  TIPOS_DE_DOCUMENTO,
} from "@/modulos/regularizacao/regras";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { dataCurta } from "../situacao";
import { SituacaoDoDocumentoNaTela } from "./situacao-do-documento";

/** O documento aberto por quem só vê: os mesmos dados, sem campos. */
export function JanelaDeLeitura({
  documento: d,
  hoje,
  foco,
  aoFechar,
}: {
  documento: DocumentoNaLista;
  hoje: Data;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const pares = [
    ["Prédio", d.edificacao],
    ["Tipo de documento", TIPOS_DE_DOCUMENTO[d.tipo]],
    ["Número", d.numero],
    ["Órgão emissor", d.orgao],
    ["Emitido em", d.emitidoEm && dataCurta(d.emitidoEm)],
    ["Vence em", d.venceEm && dataCurta(d.venceEm)],
    ["Observação", d.observacao],
    ["Substituído por", d.substituidoPor?.nome],
    ["Processo", d.processo && (d.processo.protocolo ?? "Sem protocolo")],
  ].filter((p): p is [string, string] => Boolean(p[1]));
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      largura="formulario"
      titulo={nomeDoDocumento(d)}
      apoio={<SituacaoDoDocumentoNaTela d={d} hoje={hoje} />}
      rodape={
        <Botao variante="secundario" onClick={aoFechar}>
          Fechar
        </Botao>
      }
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        {pares.map(([rotulo, valor]) => (
          <div key={rotulo} className="min-w-0">
            <dt className="text-leitura text-apoio">{rotulo}</dt>
            <dd className="whitespace-pre-line wrap-anywhere">{valor}</dd>
          </div>
        ))}
      </dl>
    </Dialogo>
  );
}
