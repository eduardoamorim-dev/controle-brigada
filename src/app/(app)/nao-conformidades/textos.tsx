import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { Gravidade, SituacaoDaNc } from "@/modulos/rondas/regras";
import { Etiqueta } from "@/ui/etiqueta";

export const GRAVIDADE_NA_TELA: Record<Gravidade, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

export const SITUACAO_NA_TELA: Record<SituacaoDaNc, string> = {
  aberta: "Aberta",
  em_atendimento: "Em atendimento",
  concluida: "Concluída",
};

const DA_ETIQUETA = {
  alta: { tom: "critica", icone: TriangleAlert, texto: "Gravidade alta" },
  media: { tom: "atencao", icone: CircleAlert, texto: "Gravidade média" },
  baixa: { tom: "neutra", icone: Info, texto: "Gravidade baixa" },
} as const;

export function EtiquetaDaGravidade({ gravidade }: { gravidade: Gravidade }) {
  const { tom, icone, texto } = DA_ETIQUETA[gravidade];
  return (
    <Etiqueta tom={tom} icone={icone}>
      {texto}
    </Etiqueta>
  );
}
