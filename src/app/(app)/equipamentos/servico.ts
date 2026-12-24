// As contas do diálogo "Registrar serviço", fora dele para poderem ser testadas.

import {
  marcarJunto,
  PRAZOS,
  type Prazo,
  prazosDe,
  type Tipo,
} from "@/modulos/equipamentos/regras";

type Um = { tipo: Tipo; atributos: Record<string, unknown> };

/** Os serviços que algum dos escolhidos tem, na ordem das regras. */
export function servicosDe(itens: Um[]): Prazo[] {
  const tem = new Set(itens.flatMap((i) => prazosDe(i.tipo, i.atributos)));
  return PRAZOS.filter((p) => tem.has(p));
}

/** Marcar o maior marca os menores; desmarcar é um de cada vez. */
export function marcar(
  marcados: Prazo[],
  prazo: Prazo,
  marcado: boolean,
  disponiveis: Prazo[],
): Prazo[] {
  if (!marcado) return marcados.filter((p) => p !== prazo);
  const novos = new Set([...marcados, prazo, ...marcarJunto(prazo)]);
  return disponiveis.filter((p) => novos.has(p));
}

/** Em quantos dos escolhidos este serviço vale. */
export const quantosTem = (itens: Um[], prazo: Prazo) =>
  itens.filter((i) => prazosDe(i.tipo, i.atributos).includes(prazo)).length;

export const O_PRAZO: Record<Prazo, string> = {
  recarga: "A recarga",
  teste_hidrostatico: "O teste hidrostático",
  inspecao_co2: "A inspeção",
  ensaio_mangueira: "O ensaio",
  bateria: "A troca da bateria",
};
