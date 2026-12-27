import {
  CalendarClock,
  CalendarX,
  CircleCheck,
  CircleMinus,
  FileX,
  type LucideIcon,
} from "lucide-react";
import type { PredioNaRegularizacao } from "@/modulos/regularizacao/consulta";
import { Etiqueta } from "@/ui/etiqueta";

/** O que a lista e a ficha sabem da regularização de um prédio. */
export type Regularizacao = Pick<
  PredioNaRegularizacao,
  "situacao" | "documento"
>;

// A situação do prédio quanto ao AVCB ou CLCB, como etiqueta: ícone, cor e
// palavra juntos. As palavras são as da especificação da tela de Prédios.
const SITUACOES: Record<
  Regularizacao["situacao"],
  {
    tom: "critica" | "atencao" | "ok" | "neutra";
    icone: LucideIcon;
    texto: string;
  }
> = {
  sem_documento: { tom: "critica", icone: FileX, texto: "Sem documento" },
  vencido: { tom: "critica", icone: CalendarX, texto: "Vencido" },
  breve: { tom: "atencao", icone: CalendarClock, texto: "Vence em breve" },
  em_dia: { tom: "ok", icone: CircleCheck, texto: "Em dia" },
  sem_vencimento: { tom: "ok", icone: CircleCheck, texto: "Sem vencimento" },
  dispensado: { tom: "neutra", icone: CircleMinus, texto: "Dispensado" },
};

export const textoDaSituacao = (situacao: Regularizacao["situacao"]) =>
  SITUACOES[situacao].texto;

export function EtiquetaDoAvcb({
  situacao,
}: {
  situacao: Regularizacao["situacao"];
}) {
  const { tom, icone, texto } = SITUACOES[situacao];
  return (
    <Etiqueta tom={tom} icone={icone}>
      {texto}
    </Etiqueta>
  );
}

/** "2026-12-23" vira "23/12/2026". Sem `new Date`, que mudaria o dia. */
export const dataCurta = (data: string) => data.split("-").reverse().join("/");

/** Quem não vê o assunto lê um traço: não é zero nem "sem documento". */
export const TRACO = "—";

/**
 * Nome que não cabe numa linha da tabela: a célula não quebra (`TD`), quem
 * quebra é o conteúdo. Vai com `title`, para o que ainda passar de duas.
 */
export const DUAS_LINHAS = "line-clamp-2 whitespace-normal wrap-anywhere";
