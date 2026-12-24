"use server";

import { exigirContexto } from "@/modulos/identidade/sessao";
import { type FiltrosDeAlertas, listarAlertas } from "./consulta";

// Tudo o que é exportado daqui é endereço público.

const TEXTOS = [
  "assunto",
  "quando",
  "resposta",
  "tipo",
  "unidadeId",
  "edificacaoId",
  "busca",
] as const;

/** Para a busca: o que a pessoa digita não vai no endereço da página. */
export async function buscarAlertas(filtros: FiltrosDeAlertas) {
  const { ator } = await exigirContexto();
  // O que chega do navegador pode ser qualquer coisa: só passa o tipo certo.
  const pedido = (filtros ?? {}) as Record<string, unknown>;
  const lidos: FiltrosDeAlertas = {};
  for (const nome of TEXTOS) {
    const valor = pedido[nome];
    if (typeof valor === "string") lidos[nome] = valor;
  }
  if (typeof pedido.pagina === "number") lidos.pagina = pedido.pagina;
  return listarAlertas(ator, lidos);
}
