import { plural } from "./arvore";

/** A frase a mais do "Arquivar", quando alguém tem cargo só ali. */
export const avisoDeSoAqui = (pessoas = 0) =>
  pessoas === 0
    ? ""
    : ` ${plural(pessoas, "pessoa tem", "pessoas têm")} cargo só aqui e ${pessoas === 1 ? "fica" : "ficam"} sem acesso a este lugar até ele voltar.`;
