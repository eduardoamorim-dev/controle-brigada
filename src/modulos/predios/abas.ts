import "server-only";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { temRegularizacao } from "@/modulos/regularizacao/comum";
import { ABAS_DE_PREDIOS, type AbaDePredios } from "./endereco";

// Quem abre `/predios` e quais abas da lista vê. Uma função só, para a página,
// os desvios dos endereços antigos e o menu.
//
// As regras são as das duas páginas de antes, sem mudar quem vê o quê:
//   Prédios      /empresa/estrutura   qualquer pessoa com cargo (só para ver)
//   Documentos   /regularizacao       `temRegularizacao`
//   Processos    /regularizacao       `temRegularizacao`
// Em qualquer lugar: o corte por prédio é das consultas.

/**
 * A lista de prédios abre, só para ver, a quem tem algum cargo: ver a
 * estrutura não tem permissão própria. É a regra de `/empresa/estrutura`.
 */
export const podeAbrirPredios = (ator: Ator) => ator.concessoes.length > 0;

/**
 * O item "Prédios" do MENU. Não é a mesma pergunta de quem abre a página: o
 * menu de antes só mostrava "Estrutura" a quem edita a estrutura em algum
 * lugar e "Regularização" a quem tem a regularização em algum lugar. O item
 * novo aparece exatamente para quem via um dos dois; quem só abria a Estrutura
 * pelo endereço (um brigadista) continua abrindo, sem ganhar item de menu.
 */
export const vePrediosNoMenu = (ator: Ator) =>
  pode(ator, "empresa.estrutura") || temRegularizacao(ator);

const VE: Record<AbaDePredios, (ator: Ator) => boolean> = {
  predios: podeAbrirPredios,
  documentos: temRegularizacao,
  processos: temRegularizacao,
};

export type AbasDePredios = {
  /** As que a pessoa vê, na ordem da tela. Vazia: não abre `/predios`. */
  abas: AbaDePredios[];
  /** A primeira que pode. Null: nenhuma. */
  primeira: AbaDePredios | null;
  /**
   * A aba a mostrar para a que foi pedida no endereço: a pedida, se a pessoa a
   * vê; senão a primeira que pode. Null: nenhuma, a página recusa.
   */
  mostrar: (pedida: AbaDePredios) => AbaDePredios | null;
};

export function abasDePredios(ator: Ator): AbasDePredios {
  const abas = ABAS_DE_PREDIOS.filter((aba) => VE[aba](ator));
  const primeira = abas[0] ?? null;
  return {
    abas,
    primeira,
    mostrar: (pedida) => (abas.includes(pedida) ? pedida : primeira),
  };
}
