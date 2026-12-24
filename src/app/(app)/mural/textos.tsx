import {
  Archive,
  CalendarClock,
  CircleCheck,
  CircleDot,
  TriangleAlert,
} from "lucide-react";
import type { SituacaoDoAviso } from "@/modulos/mural/regras";
import { Etiqueta } from "@/ui/etiqueta";
import { dataPorExtenso } from "../equipamentos/textos";

export function periodo(a: { valeDe: string; valeAte: string | null }) {
  return a.valeAte
    ? `De ${dataPorExtenso(a.valeDe)} a ${dataPorExtenso(a.valeAte)}`
    : `A partir de ${dataPorExtenso(a.valeDe)}`;
}

export function EtiquetaImportante() {
  return (
    <Etiqueta tom="critica" icone={TriangleAlert}>
      Importante
    </Etiqueta>
  );
}

export function EtiquetaNaoLido({ mudou }: { mudou: boolean }) {
  return (
    <Etiqueta tom="atencao" icone={CircleDot}>
      {mudou ? "Mudou desde que você leu" : "Não lido"}
    </Etiqueta>
  );
}

const SITUACAO = {
  programado: ["Programado", "neutra", CalendarClock],
  vigente: ["No mural", "ok", CircleCheck],
  vencido: ["Vencido", "neutra", CalendarClock],
  arquivado: ["Arquivado", "neutra", Archive],
} as const;

export function EtiquetaDaSituacao({
  situacao,
}: {
  situacao: SituacaoDoAviso;
}) {
  const [texto, tom, icone] = SITUACAO[situacao];
  return (
    <Etiqueta tom={tom} icone={icone}>
      {texto}
    </Etiqueta>
  );
}

export const leram = (n: number) => (n === 1 ? "1 leu" : `${n} leram`);
