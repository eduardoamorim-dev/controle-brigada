import {
  CalendarClock,
  CalendarX,
  CircleCheck,
  CircleQuestionMark,
} from "lucide-react";
import type { SituacaoDePrazo } from "@/modulos/equipamentos/regras";
import { Etiqueta } from "@/ui/etiqueta";

export const DA_SITUACAO = {
  vencido: { tom: "critica", icone: CalendarX },
  breve: { tom: "atencao", icone: CalendarClock },
  sem_data: { tom: "atencao", icone: CircleQuestionMark },
  em_dia: { tom: "ok", icone: CircleCheck },
} as const;

export function EtiquetaDePrazo({
  situacao,
  children,
}: {
  situacao: SituacaoDePrazo;
  children: string;
}) {
  const { tom, icone } = DA_SITUACAO[situacao];
  return (
    <Etiqueta tom={tom} icone={icone}>
      {children}
    </Etiqueta>
  );
}
