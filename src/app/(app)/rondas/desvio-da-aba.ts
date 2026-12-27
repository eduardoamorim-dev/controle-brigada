import { redirect } from "next/navigation";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  type EnderecoAntigoDeRondas,
  enderecoNovoDeRondas,
} from "@/modulos/rondas/endereco";

/**
 * O desvio dos dois endereços que viraram aba (`/rondas/programacao` e
 * `/rondas/checklists`). A sessão vem primeiro, como em todo desvio da casa:
 * quem não entrou vai para a entrada. Nada aqui vai ao banco: quem confere se
 * a pessoa vê a aba é a tela de Rondas. O endereço novo sai do tradutor do
 * módulo, que não copia nada do antigo.
 */
export async function irParaAAba(
  de: "programacao" | "checklists",
): Promise<never> {
  await exigirContexto();
  redirect(enderecoNovoDeRondas({ de }));
}

/**
 * O desvio dos endereços que viraram JANELA: planejar, mudar programação,
 * distribuir e a inspeção feita. A mesma conta: a sessão primeiro, nada vai
 * ao banco, e o endereço novo sai do tradutor do módulo. Dos endereços da
 * ronda, o filtro, o pavimento e a página que vierem na busca continuam.
 * Quem confere se a pessoa pode abrir a janela é a tela que a mostra: sem
 * permissão, a tela abre sem a janela.
 */
export async function irParaAJanela(
  antigo: EnderecoAntigoDeRondas,
  busca: Record<string, string | string[] | undefined> = {},
): Promise<never> {
  await exigirContexto();
  redirect(enderecoNovoDeRondas(antigo, busca));
}
