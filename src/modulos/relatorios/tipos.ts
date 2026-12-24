// Sem servidor: a tela importa.

export const RELATORIOS = [
  "equipamentos",
  "inspecoes",
  "nao-conformidades",
  "pessoas",
  "atas",
] as const;
export type Relatorio = (typeof RELATORIOS)[number];

export const RELATORIOS_NA_FRASE: Record<Relatorio, string> = {
  equipamentos: "equipamentos",
  inspecoes: "inspeções",
  "nao-conformidades": "não-conformidades",
  pessoas: "pessoas",
  atas: "atas",
};

/** Rascunho não sai no relatório: só quem cuida da ata o vê. */
export const SITUACOES_DA_ATA_NO_RELATORIO = [
  "publicada",
  "cancelada",
] as const;

/** Cada relatório usa os que fazem sentido para ele e ignora os outros. */
export type FiltrosDoRelatorio = {
  /**
   * Inspeções (quando foi salva), não-conformidades (quando foi aberta) e
   * atas (o dia da reunião).
   */
  de?: string;
  ate?: string;
  /** A situação do equipamento, da não-conformidade ou da ata. */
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
