// As frases da tela de empresa suspensa. O motivo não aparece: é assunto de
// quem suspendeu e de quem administra a empresa.

/** Troque aqui quando houver endereço ou telefone de suporte. */
export const CONTATO_DO_SUPORTE = "Fale com o suporte do Controle de Brigada.";

export function textoDaSuspensao(caso: {
  empresa: string;
  ehMaster: boolean;
}): string {
  const contato = caso.ehMaster
    ? CONTATO_DO_SUPORTE
    : "Fale com quem administra a conta da sua empresa.";
  return `O acesso de ${caso.empresa} está suspenso. Nada foi apagado. ${contato}`;
}

/** O que está no aparelho; `ate` já vem formatado. */
export function textoDasGuardadas(quantas: number, ate?: string): string {
  const frase =
    quantas === 1
      ? "Há 1 inspeção guardada neste aparelho."
      : `Há ${quantas} inspeções guardadas neste aparelho.`;
  if (!ate) return frase;
  return `${frase} ${quantas === 1 ? "Ela vale" : "Elas valem"} até ${ate}.`;
}
