import { CircleCheck, CircleDashed, CircleSlash } from "lucide-react";
import { Etiqueta } from "@/ui/etiqueta";

export type Situacao = "aberto" | "fechado" | "cancelado";

export const SITUACAO_NA_TELA: Record<Situacao, string> = {
  aberto: "Aberto",
  fechado: "Fechado",
  cancelado: "Cancelado",
};

const DA_SITUACAO = {
  aberto: { tom: "atencao", icone: CircleDashed },
  fechado: { tom: "ok", icone: CircleCheck },
  cancelado: { tom: "neutra", icone: CircleSlash },
} as const;

export function EtiquetaDoTreinamento({ situacao }: { situacao: Situacao }) {
  return (
    <Etiqueta {...DA_SITUACAO[situacao]}>{SITUACAO_NA_TELA[situacao]}</Etiqueta>
  );
}

export const horas = (n: number) => (n === 1 ? "1 hora" : `${n} horas`);
export const meses = (n: number | null) =>
  n === null ? "Sem validade" : n === 1 ? "1 mês" : `${n} meses`;
