// Regras das rondas e das não-conformidades, sem banco e sem servidor: a tela
// usa as mesmas (docs/design/rondas.md).
import {
  type Data,
  diasEntre,
  hojeEmBrasilia,
  somarDias,
  somarMeses,
} from "@/modulos/equipamentos/regras";

// ---------------------------------------------------------------- filtros

/**
 * As abas da página de uma ronda (o "mostrar" do endereço). Aqui, sem banco,
 * porque o leitor do endereço e a tela também usam.
 */
export const FILTROS_DA_RONDA = [
  "falta",
  "feitos",
  "sem_acesso",
  "com_problema",
  "manutencao",
] as const;
export type FiltroDaRonda = (typeof FILTROS_DA_RONDA)[number];

// ---------------------------------------------------------------- mês

/** "AAAA-MM": compara como texto. */
export type Mes = string;

/**
 * O "hoje" das rondas: o dia só vira às 2h de Brasília, para o turno da noite
 * do último dia do mês terminar na ronda dele.
 */
export const hojeDasRondas = (agora = new Date()): Data =>
  hojeEmBrasilia(new Date(agora.getTime() - 2 * 60 * 60 * 1000));

export const mesDe = (data: Data): Mes => data.slice(0, 7);

export const somarAoMes = (mes: Mes, n: number): Mes =>
  mesDe(somarMeses(`${mes}-01`, n));

const mesesEntre = (de: Mes, ate: Mes) =>
  (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 +
  Number(ate.slice(5)) -
  Number(de.slice(5));

/** 0 é "só uma vez". */
export const REPETICOES = [1, 2, 3, 6, 0] as const;
/** null é "último dia do mês". */
export const DIAS_PARA_FAZER = [null, 5, 10, 15, 20, 25] as const;

export function fazerAte(mes: Mes, dia: number | null): Data {
  if (dia) return `${mes}-${String(dia).padStart(2, "0")}`;
  return somarDias(`${somarAoMes(mes, 1)}-01`, -1);
}

export function temRondaNoMes(
  { mesInicial, repeticao }: { mesInicial: Mes; repeticao: number },
  mes: Mes,
): boolean {
  const passados = mesesEntre(mesInicial, mes);
  if (passados < 0) return false;
  return repeticao === 0 ? passados === 0 : passados % repeticao === 0;
}

/** Se o dia de fazer já passou neste mês, a primeira ronda é no próximo. */
export function primeiroMesValido(
  mesPedido: Mes,
  dia: number | null,
  hoje: Data,
): Mes {
  return fazerAte(mesPedido, dia) < hoje ? somarAoMes(mesPedido, 1) : mesPedido;
}

// ---------------------------------------------------------------- ronda

export const DIAS_DE_PERTO_DO_FIM = 7;

export type SituacaoDaRonda =
  | "nao_comecou"
  | "em_andamento"
  | "perto_do_fim"
  | "atrasada"
  | "concluida"
  | "incompleta";

/**
 * O mês passado está fechado mesmo que a tarefa das 2h ainda não tenha rodado:
 * toda leitura e toda escrita perguntam isto, e nunca só "fechada em".
 */
export const rondaAberta = (
  ronda: { mes: Mes; fechadaEm: unknown },
  hoje: Data,
) => !ronda.fechadaEm && ronda.mes === mesDe(hoje);

export function situacaoDaRonda(
  ronda: { mes: Mes; fechadaEm: unknown; fazerAte: Data },
  { total, resolvidos }: { total: number; resolvidos: number },
  hoje: Data,
): { situacao: SituacaoDaRonda; dias: number } {
  const faltam = total - resolvidos;
  const dias = diasEntre(hoje, ronda.fazerAte);
  if (faltam <= 0 && total > 0) return { situacao: "concluida", dias };
  if (!rondaAberta(ronda, hoje)) return { situacao: "incompleta", dias };
  if (dias < 0) return { situacao: "atrasada", dias };
  if (dias <= DIAS_DE_PERTO_DO_FIM) return { situacao: "perto_do_fim", dias };
  return {
    situacao: resolvidos > 0 ? "em_andamento" : "nao_comecou",
    dias,
  };
}

// ---------------------------------------------------------------- inspeção

export const RESPOSTAS = ["conforme", "nao_conforme", "nao_se_aplica"] as const;
export type Resposta = (typeof RESPOSTAS)[number];

export const MOTIVOS_SEM_ACESSO = {
  porta_trancada: "Porta trancada",
  passagem_bloqueada: "Passagem bloqueada",
  area_interditada: "Área interditada",
  nao_encontrado: "Não encontrei o equipamento",
  outro: "Outro",
} as const;
export type MotivoSemAcesso = keyof typeof MOTIVOS_SEM_ACESSO;

export const FOTOS_POR_ITEM = 3;
/** Depois de reduzida no aparelho. */
export const BYTES_DA_FOTO = 3 * 1024 * 1024;
export const PIXELS_DA_FOTO = 24_000_000;

// ---------------------------------------------------------------- não-conformidade

export const GRAVIDADES = ["alta", "media", "baixa"] as const;
export type Gravidade = (typeof GRAVIDADES)[number];

const DIAS_DA_GRAVIDADE: Record<Gravidade, number> = {
  alta: 3,
  media: 15,
  baixa: 30,
};

export const prazoSugerido = (gravidade: Gravidade, hoje: Data): Data =>
  somarDias(hoje, DIAS_DA_GRAVIDADE[gravidade]);

export const SITUACOES_DA_NC = [
  "aberta",
  "em_atendimento",
  "concluida",
] as const;
export type SituacaoDaNc = (typeof SITUACOES_DA_NC)[number];

export type AcaoNaNc =
  | "definir_responsavel"
  | "contar"
  | "mudar_gravidade"
  | "mudar_prazo"
  | "concluir"
  | "reabrir";

/** A tabela de transições. Null: não vale nesta situação. */
export function depoisDe(
  situacao: SituacaoDaNc,
  acao: AcaoNaNc,
): SituacaoDaNc | null {
  if (acao === "reabrir") {
    return situacao === "concluida" ? "em_atendimento" : null;
  }
  if (situacao === "concluida") return null;
  if (acao === "concluir") return "concluida";
  return acao === "definir_responsavel" ? "em_atendimento" : situacao;
}

export const CONCLUSOES = ["resolvido", "engano"] as const;
export type Conclusao = (typeof CONCLUSOES)[number];
