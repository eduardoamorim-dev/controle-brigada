import {
  CalendarClock,
  CalendarX,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
} from "lucide-react";
import type { SituacaoDaRonda } from "@/modulos/rondas/regras";
import { Etiqueta } from "@/ui/etiqueta";

const formatar = (mes: string, opcoes: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { ...opcoes, timeZone: "UTC" }).format(
    new Date(`${mes}-01T12:00:00Z`),
  );

export const nomeDoMes = (mes: string) => formatar(mes, { month: "long" });

/** "Dezembro de 2026". */
export function mesPorExtenso(mes: string) {
  const texto = formatar(mes, { month: "long", year: "numeric" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** "31/12". */
export const diaEMes = (data: string) =>
  `${data.slice(8, 10)}/${data.slice(5, 7)}`;

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

export function EtiquetaDaRonda({
  situacao,
  dias: restam,
  faltam,
}: {
  situacao: SituacaoDaRonda;
  dias: number;
  faltam: number;
}) {
  switch (situacao) {
    case "nao_comecou":
      return (
        <Etiqueta tom="neutra" icone={Circle}>
          Não começou
        </Etiqueta>
      );
    case "em_andamento":
      return (
        <Etiqueta tom="neutra" icone={CircleDashed}>
          Em andamento
        </Etiqueta>
      );
    case "perto_do_fim":
      return (
        <Etiqueta tom="atencao" icone={CalendarClock}>
          {restam === 0
            ? "Termina hoje"
            : `${restam === 1 ? "Falta" : "Faltam"} ${dias(restam)}`}
        </Etiqueta>
      );
    case "atrasada":
      return (
        <Etiqueta tom="critica" icone={CalendarX}>
          Atrasada há {dias(-restam)}
        </Etiqueta>
      );
    case "concluida":
      return (
        <Etiqueta tom="ok" icone={CircleCheck}>
          Concluída
        </Etiqueta>
      );
    case "incompleta":
      return (
        <Etiqueta tom="critica" icone={CircleAlert}>
          Incompleta: {faltam === 1 ? "faltou 1" : `faltaram ${faltam}`}
        </Etiqueta>
      );
  }
}

export const repeticaoNaTela = (n: number) =>
  n === 0 ? "Só uma vez" : n === 1 ? "Todo mês" : `A cada ${n} meses`;
