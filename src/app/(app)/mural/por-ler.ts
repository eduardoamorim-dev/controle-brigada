import "server-only";
import { cache } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { avisosNaoLidos } from "@/modulos/mural/consulta";

/**
 * O que falta ler, uma vez por pedido: o menu e o Painel perguntam o mesmo, e o
 * banco responde uma vez só. Quem chama trata a falha.
 */
export const avisosPorLer = cache(async () => {
  const { ator } = await exigirContexto();
  return avisosNaoLidos(ator);
});
