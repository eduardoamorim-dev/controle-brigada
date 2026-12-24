import {
  type Data,
  situacaoDoPrazo,
  somarMeses,
} from "@/modulos/equipamentos/regras";

// Validade dos treinamentos, sem banco.
//
// PROVISÓRIO, até o dono confirmar:
// - só a presença "presente" em treinamento FECHADO dá validade: confirmar a
//   própria presença, sozinho, não dá certificado;
// - a validade é a do tipo no dia em que o treinamento foi criado;
// - vale a participação mais recente de cada pessoa em cada tipo;
// - os tipos iniciais saem do protótipo, todos com 12 meses;
// - quem cuida vê a lista de presença inteira do treinamento; o instrutor sem
//   permissão, só enquanto está aberto;
// - nome de outra pessoa, fora dela, só de quem já se vê com brigada.ver:
//   cuidar dos treinamentos sozinho não mostra ninguém;
// - a pessoa é de um lugar pelo cargo que vale nele;
// - tipo arquivado e pessoa suspensa não entram no que vence;
// - até 100 tipos ativos e 500 no total: arquivado não se apaga, para as turmas
//   antigas continuarem com o nome dele;
// - até 20.000 turmas na empresa, canceladas inclusive: turma não se apaga;
// - até 50 turmas criadas por pessoa por dia;
// - quem não cuida dos tipos da empresa recebe os arquivados só das turmas que
//   vê, e quem só participa, apenas os tipos das próprias turmas;
// - a data de uma turma vai até 5 anos para trás.

export const TIPOS_INICIAIS = [
  "Reciclagem anual",
  "Primeiros socorros",
  "Combate prático",
  "Simulado de abandono",
  "Uso de extintores e hidrantes",
] as const;

export const PARTICIPANTES_POR_TREINAMENTO = 500;
export const TIPOS_POR_EMPRESA = 100;
export const TIPOS_NO_TOTAL = 500;
export const TREINAMENTOS_POR_EMPRESA = 20_000;
/** Pode precisar subir para quem lançar o histórico antigo em lote. */
export const TREINAMENTOS_POR_PESSOA_POR_DIA = 50;
export const TREINAMENTOS_POR_PAGINA = 50;
export const ANOS_PARA_TRAS = 5;

export type Presenca = "presente" | "ausente";

export type Feito = {
  data: Data;
  /** Null: sem validade. */
  validadeMeses: number | null;
};

/** Null: não vence. No fim do mês vale o último dia (29/02 + 12 = 28/02). */
export const venceEm = ({ data, validadeMeses }: Feito): Data | null =>
  validadeMeses === null ? null : somarMeses(data, validadeMeses);

export type SituacaoDoCertificado = "vencido" | "breve" | "em_dia";

/** "Breve" são os mesmos 30 dias dos equipamentos. */
export function situacaoDoCertificado(
  vence: Data | null,
  hoje: Data,
): SituacaoDoCertificado {
  if (!vence) return "em_dia";
  const situacao = situacaoDoPrazo(vence, hoje);
  return situacao === "sem_data" ? "em_dia" : situacao;
}
