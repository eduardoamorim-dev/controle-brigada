// O catálogo dos relatórios na tela: título, descrição e quais filtros cada um
// tem. A lista lê os títulos e as descrições; a janela, os filtros. Veio
// inteiro do cartão antigo, sem mudar palavra.

import {
  DO_TIPO,
  SITUACOES,
  type Situacao,
  TIPOS,
} from "@/modulos/equipamentos/regras";
import {
  SITUACOES as SITUACOES_DO_DOCUMENTO,
  SITUACOES_DO_PROCESSO,
  TIPOS_DE_DOCUMENTO,
  TIPOS_DE_PROCESSO,
} from "@/modulos/regularizacao/regras";
import {
  DA_SITUACAO_DO_DOCUMENTO,
  DA_SITUACAO_DO_PREDIO,
  type Relatorio,
  SITUACOES_DA_ATA_NO_RELATORIO,
  SITUACOES_DA_EXIGENCIA_NO_RELATORIO,
  SITUACOES_DA_TURMA_NO_RELATORIO,
  SITUACOES_DO_CERTIFICADO_NO_RELATORIO,
  SITUACOES_DO_PREDIO_NO_RELATORIO,
} from "@/modulos/relatorios/tipos";
import { SITUACOES_DA_NC, type SituacaoDaNc } from "@/modulos/rondas/regras";
// As três palavras da situação da turma são as da tela de Treinamentos: só
// leitura. Se aquela peça mudar de nome ou de chaves, o `typecheck` acusa aqui.
import { SITUACAO_NA_TELA as DA_TURMA } from "../treinamentos/textos";

const DA_SITUACAO: Record<Situacao, string> = {
  em_uso: "Em uso",
  manutencao: "Em manutenção",
  retirado: "Retirado",
};
const DA_ATA: Record<(typeof SITUACOES_DA_ATA_NO_RELATORIO)[number], string> = {
  publicada: "Publicada",
  cancelada: "Cancelada",
};
// As mesmas palavras do arquivo: quem filtra aqui lê igual na coluna.
const DO_CERTIFICADO: Record<
  (typeof SITUACOES_DO_CERTIFICADO_NO_RELATORIO)[number],
  string
> = { em_dia: "Em dia", breve: "Vence em 30 dias", vencido: "Vencido" };
const DA_NC: Record<SituacaoDaNc, string> = {
  aberta: "Aberta",
  em_atendimento: "Em atendimento",
  concluida: "Concluída",
};
const DA_EXIGENCIA: Record<
  (typeof SITUACOES_DA_EXIGENCIA_NO_RELATORIO)[number],
  string
> = {
  aberta: "Abertas (com as vencidas)",
  vencida: "Vencidas",
  cumprida: "Cumpridas",
};

const TIPOS_DE_EQUIPAMENTO: [string, string][] = TIPOS.map((t) => [
  t,
  DO_TIPO[t].nome,
]);

/** O servidor recusa filtro que o relatório não usa: cada um mostra os seus. */
export const RELATORIO: Record<
  Relatorio,
  {
    titulo: string;
    texto: string;
    periodo?: string;
    situacoes?: { vazio: string; opcoes: [string, string][] };
    tipos?: [string, string][];
    /** O relatório deixa os prédios arquivados de fora: o filtro também. */
    semArquivados?: boolean;
  }
> = {
  equipamentos: {
    titulo: "Equipamentos",
    texto: "Cada equipamento, onde está e quando vence.",
    situacoes: {
      vazio: "Em uso e em manutenção",
      opcoes: SITUACOES.map((s) => [s, DA_SITUACAO[s]]),
    },
    tipos: TIPOS_DE_EQUIPAMENTO,
  },
  inspecoes: {
    titulo: "Inspeções",
    texto: "O que foi conferido nas rondas, com o resultado.",
    periodo: "Feita",
    tipos: TIPOS_DE_EQUIPAMENTO,
  },
  "nao-conformidades": {
    titulo: "Não-conformidades",
    texto: "Os problemas abertos, com responsável, prazo e conclusão.",
    periodo: "Aberta",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_NC.map((s) => [s, DA_NC[s]]),
    },
    tipos: TIPOS_DE_EQUIPAMENTO,
  },
  pessoas: {
    titulo: "Pessoas",
    texto: "Quem é da empresa, com os cargos e onde valem.",
  },
  atas: {
    titulo: "Atas",
    // Sem o texto da ata e sem nome de ninguém: só os números.
    texto:
      "Cada ata publicada ou cancelada, com quantos assinaram e as deliberações abertas.",
    periodo: "Reunião",
    situacoes: {
      vazio: "Publicadas e canceladas",
      opcoes: SITUACOES_DA_ATA_NO_RELATORIO.map((s) => [s, DA_ATA[s]]),
    },
  },
  turmas: {
    titulo: "Turmas de treinamento",
    texto:
      "Cada turma, com o instrutor e quantos se inscreveram e estiveram presentes.",
    periodo: "Realizado",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_TURMA_NO_RELATORIO.map((s) => [s, DA_TURMA[s]]),
    },
  },
  certificados: {
    titulo: "Certificados de treinamento",
    // Sem período: é a situação de hoje. O lugar é o do cargo da pessoa.
    texto:
      "O treinamento mais recente de cada pessoa em cada curso, e quando vence.",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DO_CERTIFICADO_NO_RELATORIO.map((s) => [
        s,
        DO_CERTIFICADO[s],
      ]),
    },
  },
  documentos: {
    titulo: "Documentos de regularização",
    // Quem não tem a data do período some quando há período: o cartão avisa.
    texto:
      "Cada AVCB, CLCB, projeto ou laudo, com o vencimento. Com período, os sem vencimento ficam de fora.",
    periodo: "Vence",
    situacoes: {
      vazio: "Em vigor",
      opcoes: SITUACOES_DO_DOCUMENTO.map((s) => [
        s,
        DA_SITUACAO_DO_DOCUMENTO[s],
      ]),
    },
    tipos: Object.entries(TIPOS_DE_DOCUMENTO),
  },
  processos: {
    titulo: "Processos de regularização",
    texto:
      "Cada processo junto aos bombeiros, com as exigências e as vistorias. Com período, os não protocolados ficam de fora.",
    periodo: "Protocolado",
    situacoes: {
      vazio: "Todas",
      opcoes: Object.entries(SITUACOES_DO_PROCESSO),
    },
    tipos: Object.entries(TIPOS_DE_PROCESSO),
  },
  exigencias: {
    titulo: "Exigências dos bombeiros",
    texto:
      "Cada exigência, com o processo, o prazo e quando foi cumprida. Com período, as sem prazo ficam de fora.",
    periodo: "Prazo",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_EXIGENCIA_NO_RELATORIO.map((s) => [
        s,
        DA_EXIGENCIA[s],
      ]),
    },
    tipos: Object.entries(TIPOS_DE_PROCESSO),
  },
  predios: {
    titulo: "Situação por prédio",
    texto:
      "Um prédio por linha: como está o AVCB ou CLCB e se há processo em aberto.",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DO_PREDIO_NO_RELATORIO.map((s) => [
        s,
        s === "irregulares"
          ? "Irregulares (sem documento ou vencido)"
          : DA_SITUACAO_DO_PREDIO[s],
      ]),
    },
    semArquivados: true,
  },
};

/** Relatórios de poucas colunas, que já abrem com o papel em pé. */
export const CABEM_EM_PE: Relatorio[] = ["certificados", "pessoas"];
