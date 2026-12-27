import { Check, Minus, X } from "lucide-react";
import type { Resposta } from "@/modulos/rondas/regras";

export const NA_TELA: Record<
  Resposta,
  { rotulo: string; icone: typeof Check; cor: string }
> = {
  conforme: {
    rotulo: "Conforme",
    icone: Check,
    cor: "border-ok bg-ok-suave text-ok",
  },
  nao_conforme: {
    rotulo: "Não conforme",
    icone: X,
    cor: "border-critico bg-critico-suave text-critico",
  },
  nao_se_aplica: {
    rotulo: "Não se aplica",
    icone: Minus,
    cor: "border-borda-controle bg-tela text-texto",
  },
};
