// Sem servidor: a tela importa.

export const RELATORIOS = [
  "equipamentos",
  "inspecoes",
  "nao-conformidades",
  "pessoas",
] as const;
export type Relatorio = (typeof RELATORIOS)[number];

export const RELATORIOS_NA_FRASE: Record<Relatorio, string> = {
  equipamentos: "equipamentos",
  inspecoes: "inspeções",
  "nao-conformidades": "não-conformidades",
  pessoas: "pessoas",
};

/** Cada relatório usa os que fazem sentido para ele e ignora os outros. */
export type FiltrosDoRelatorio = {
  /** Inspeções (quando foi salva) e não-conformidades (quando foi aberta). */
  de?: string;
  ate?: string;
  /** Equipamentos: a situação do equipamento. Não-conformidades: a dela. */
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
