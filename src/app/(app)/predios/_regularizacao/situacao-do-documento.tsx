import { Archive, CalendarOff, Replace } from "lucide-react";
import { type Data, diasEntre } from "@/modulos/equipamentos/regras";
import type { DocumentoNaLista } from "@/modulos/regularizacao/consulta";
import { Etiqueta } from "@/ui/etiqueta";
import { EtiquetaDePrazo } from "../../equipamentos/etiqueta-de-prazo";
import { textoDoPrazo } from "../../equipamentos/textos";

/** Em vigor: nem arquivado nem substituído. Só destes se faz a renovação. */
export const emVigor = (d: DocumentoNaLista) =>
  d.situacao !== "arquivado" && d.situacao !== "substituido";

export function SituacaoDoDocumentoNaTela({
  d,
  hoje,
}: {
  d: DocumentoNaLista;
  hoje: Data;
}) {
  switch (d.situacao) {
    case "vencido":
    case "breve":
      return (
        <EtiquetaDePrazo situacao={d.situacao}>
          {textoDoPrazo(
            d.situacao,
            d.venceEm ? diasEntre(hoje, d.venceEm) : null,
          )}
        </EtiquetaDePrazo>
      );
    case "em_dia":
      return <EtiquetaDePrazo situacao="em_dia">Em dia</EtiquetaDePrazo>;
    case "sem_vencimento":
      return (
        <Etiqueta tom="neutra" icone={CalendarOff}>
          Sem vencimento
        </Etiqueta>
      );
    case "substituido":
      return (
        <Etiqueta tom="neutra" icone={Replace}>
          Substituído
        </Etiqueta>
      );
    case "arquivado":
      return (
        <Etiqueta tom="neutra" icone={Archive}>
          Arquivado
        </Etiqueta>
      );
  }
}

/** De onde o documento saiu, quando saiu de um processo. */
export const origemNoProcesso = (p: { protocolo: string | null }) =>
  p.protocolo
    ? `Saiu do processo de protocolo ${p.protocolo}`
    : "Saiu de um processo junto aos bombeiros";
