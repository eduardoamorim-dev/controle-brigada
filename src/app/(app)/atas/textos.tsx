import { CircleCheck, CircleDashed, CircleSlash } from "lucide-react";
import { Etiqueta } from "@/ui/etiqueta";

export type Situacao = "rascunho" | "publicada" | "cancelada";

export const SITUACAO_NA_TELA: Record<Situacao, string> = {
  rascunho: "Rascunho",
  publicada: "Publicada",
  cancelada: "Cancelada",
};

const DA_SITUACAO = {
  rascunho: { tom: "atencao", icone: CircleDashed },
  publicada: { tom: "ok", icone: CircleCheck },
  cancelada: { tom: "neutra", icone: CircleSlash },
} as const;

export function EtiquetaDaAta({ situacao }: { situacao: Situacao }) {
  return (
    <Etiqueta {...DA_SITUACAO[situacao]}>{SITUACAO_NA_TELA[situacao]}</Etiqueta>
  );
}

/** O número só existe depois de publicar. */
export const nomeDaAta = (numero: number | null, titulo: string) =>
  numero === null ? titulo : `Ata nº ${numero}: ${titulo}`;

// O fuso vai escrito: o servidor e o navegador têm de mostrar a mesma hora.
const DIA_E_HORA = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export const diaEHora = (quando: Date | string) =>
  DIA_E_HORA.format(new Date(quando));

export const quantas = (n: number, uma: string, varias = `${uma}s`) =>
  `${n} ${n === 1 ? uma : varias}`;
