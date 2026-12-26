// Sem servidor: a tela importa.
import type { SituacaoDoDocumento } from "@/modulos/regularizacao/regras";

export const RELATORIOS = [
  "equipamentos",
  "inspecoes",
  "nao-conformidades",
  "pessoas",
  "atas",
  "turmas",
  "certificados",
  "documentos",
  "processos",
  "exigencias",
  "predios",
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
  documentos: "documentos de regularização",
  processos: "processos de regularização",
  exigencias: "exigências dos bombeiros",
  predios: "situação de regularização por prédio",
};

/** A situação do prédio quanto ao AVCB ou CLCB, como sai na coluna. */
export const DA_SITUACAO_DO_PREDIO = {
  sem_documento: "Sem documento",
  vencido: "Vencido",
  breve: "Vence em breve",
  em_dia: "Em dia",
  sem_vencimento: "Sem vencimento",
  dispensado: "Dispensado",
} as const;
export type SituacaoDoPredio = keyof typeof DA_SITUACAO_DO_PREDIO;

/** "irregulares" junta os sem documento e os vencidos. Vazio são todos. */
export const SITUACOES_DO_PREDIO_NO_RELATORIO = [
  "irregulares",
  "sem_documento",
  "vencido",
  "breve",
  "em_dia",
  "sem_vencimento",
  "dispensado",
] as const;

/**
 * A situação do documento, com as palavras da coluna do arquivo. O filtro usa
 * as chaves (`SITUACOES`, de regularizacao/regras); vazio são os em vigor.
 */
export const DA_SITUACAO_DO_DOCUMENTO: Record<SituacaoDoDocumento, string> = {
  vencido: "Vencido",
  breve: "Vence em breve",
  em_dia: "Em dia",
  sem_vencimento: "Sem vencimento",
  substituido: "Substituído",
  arquivado: "Arquivado",
};

/**
 * O filtro das exigências; vazio são todas. "aberta" é o que falta cumprir,
 * COM as vencidas, como a coluna "Exigências abertas" dos processos.
 */
export const SITUACOES_DA_EXIGENCIA_NO_RELATORIO = [
  "aberta",
  "vencida",
  "cumprida",
] as const;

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
   * atas (o dia da reunião), turmas (o dia do treinamento), documentos (o
   * vencimento), processos (o protocolo) e exigências (o prazo). Quem não tem
   * a data fica de fora quando há período.
   */
  de?: string;
  ate?: string;
  /**
   * A situação do equipamento, da não-conformidade, da ata, da turma, do
   * certificado, do documento, do processo ou da exigência.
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

/**
 * Os que têm folha para imprimir (o navegador salva em PDF). As exigências só
 * saem em CSV: o texto de cada uma não cabe num A4, e sem ele o papel não
 * serve. A lista fica à parte para um relatório novo só ganhar folha depois de
 * ter as colunas do papel escolhidas.
 */
export const RELATORIOS_NA_FOLHA = [
  "inspecoes",
  "nao-conformidades",
  "turmas",
  "certificados",
  "atas",
  "equipamentos",
  "pessoas",
  "documentos",
  "processos",
  "predios",
] as const satisfies readonly Relatorio[];
export type RelatorioNaFolha = (typeof RELATORIOS_NA_FOLHA)[number];

/**
 * PROVISÓRIO: o teto da folha é menor que o do CSV, porque quem monta as
 * páginas é o navegador. Fecha com a medida da tela.
 */
export const LINHAS_NA_FOLHA = 2_000;

export type FolhaDoRelatorio = {
  cabecalho: {
    empresa: string;
    /** "inspeções", "não-conformidades": como em `RELATORIOS_NA_FRASE`. */
    relatorio: string;
    /** O lugar do filtro, por extenso, ou a frase de quem não filtrou. */
    lugar: string;
    /** Os outros filtros aplicados, já em palavras. */
    filtros: { rotulo: string; valor: string }[];
    /** O nome de quem gerou. Nunca CPF nem e-mail. */
    quemGerou: string;
    /** Dia e hora de Brasília, do servidor: "25/12/2026 14:03". */
    geradoEm: string;
  };
  /**
   * Só texto, como veio do dado, sem a proteção de fórmula do CSV: a tela
   * mostra como texto e nunca como HTML.
   */
  colunas: string[];
  linhas: string[][];
  /** O papel leva menos colunas que o CSV; este é o número do CSV. */
  colunasNoCsv: number;
  /** Quantas o filtro alcança; maior que `linhas.length` quando cortou. */
  total: number;
  cortado: boolean;
  /** A frase do corte, para sair IMPRESSA no alto da folha. */
  aviso?: string;
};
