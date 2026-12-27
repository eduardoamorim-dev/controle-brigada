import type { SituacaoDoDocumento } from "@/modulos/regularizacao/regras";

export const NOME_DA_SITUACAO: Record<SituacaoDoDocumento, string> = {
  vencido: "Vencidos",
  breve: "Vencem em breve",
  em_dia: "Em dia",
  sem_vencimento: "Sem vencimento",
  substituido: "Substituídos",
  arquivado: "Arquivados",
};
