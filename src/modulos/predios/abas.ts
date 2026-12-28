import "server-only";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { temRegularizacao } from "@/modulos/regularizacao/comum";

// Quem abre `/predios` e quem ganha o item no menu. As abas Documentos e
// Processos são de quem passa em `temRegularizacao`.
//
// Quem vê cada aba:
//   Prédios      qualquer pessoa com cargo (só para ver)
//   Documentos   `temRegularizacao`
//   Processos    `temRegularizacao`
// Em qualquer lugar: o corte por prédio é das consultas.

/**
 * A lista de prédios abre, só para ver, a quem tem algum cargo: ver a
 * estrutura não tem permissão própria.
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
