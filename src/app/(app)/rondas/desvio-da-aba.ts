import { redirect } from "next/navigation";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoNovoDeRondas } from "@/modulos/rondas/endereco";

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
