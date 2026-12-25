// Sem servidor: a tela importa.

export const RELATORIOS = [
  "equipamentos",
  "inspecoes",
  "nao-conformidades",
  "pessoas",
  "atas",
  "turmas",
  "certificados",
] as const;
export type Relatorio = (typeof RELATORIOS)[number];

export const RELATORIOS_NA_FRASE: Record<Relatorio, string> = {
  equipamentos: "equipamentos",
  inspecoes: "inspeções",
  "nao-conformidades": "não-conformidades",
  pessoas: "pessoas",
  atas: "atas",
  turmas: "turmas de treinamento",
  certificados: "certificados de treinamento",
};

/** Rascunho não sai no relatório: só quem cuida da ata o vê. */
export const SITUACOES_DA_ATA_NO_RELATORIO = [
  "publicada",
  "cancelada",
] as const;

/** As turmas saem todas: a aberta já é vista por quem vê o lugar dela. */
export const SITUACOES_DA_TURMA_NO_RELATORIO = [
  "aberto",
  "fechado",
  "cancelado",
] as const;

/** "breve" são os 30 dias dos equipamentos e dos alertas. */
export const SITUACOES_DO_CERTIFICADO_NO_RELATORIO = [
  "em_dia",
  "breve",
  "vencido",
] as const;

/** Cada relatório usa os que fazem sentido para ele e ignora os outros. */
export type FiltrosDoRelatorio = {
  /**
   * Inspeções (quando foi salva), não-conformidades (quando foi aberta),
   * atas (o dia da reunião) e turmas (o dia do treinamento).
   */
  de?: string;
  ate?: string;
  /**
   * A situação do equipamento, da não-conformidade, da ata, da turma ou do
   * certificado.
   */
  situacao?: string;
  tipo?: string;
  unidadeId?: string;
  edificacaoId?: string;
};

export type ArquivoDoRelatorio = {
  arquivo: string;
  /** O CSV pronto: a tela só cria o Blob e baixa. */
  conteudo: string;
  linhas: number;
  /** Quantas o filtro alcança; maior que `linhas` quando bateu no teto. */
  total: number;
  aviso?: string;
};
