import type {
  Data,
  MotivoDeRetirada,
  Situacao,
  SituacaoDePrazo,
} from "@/modulos/equipamentos/regras";

/** "2026-12-23" vira "23/12/2026". Sem `new Date`, que mudaria o dia. */
export const dataPorExtenso = (data: Data) =>
  data.split("-").reverse().join("/");

/** A etiqueta diz só o tempo; qual é o prazo vem ao lado. */
export function textoDoPrazo(
  situacao: SituacaoDePrazo,
  dias: number | null,
): string {
  if (situacao === "sem_data" || dias === null) return "Sem data";
  if (situacao === "em_dia") return "Em dia";
  if (dias < 0)
    return dias === -1 ? "Vencido há 1 dia" : `Vencido há ${-dias} dias`;
  if (dias === 0) return "Vence hoje";
  if (dias === 1) return "Vence amanhã";
  return `Vence em ${dias} dias`;
}

/** Os atalhos e as etiquetas dos cartões: "3 vencidos". */
export function contagemDePrazo(
  situacao: "vencido" | "breve" | "sem_data",
  n: number,
): string {
  if (situacao === "vencido") return n === 1 ? "1 vencido" : `${n} vencidos`;
  if (situacao === "breve") {
    return n === 1 ? "1 vence em breve" : `${n} vencem em breve`;
  }
  return `${n} sem data`;
}

export const SITUACOES_NA_TELA: Record<Situacao, string> = {
  em_uso: "Em uso",
  manutencao: "Em manutenção",
  retirado: "Retirado",
};

export const MOTIVOS: Record<MotivoDeRetirada, string> = {
  condenado: "Condenado ou descartado",
  substituido: "Substituído por outro",
  vendido: "Vendido ou devolvido",
  perdido: "Perdido ou furtado",
  engano: "Cadastrado por engano",
  outro: "Outro",
};
