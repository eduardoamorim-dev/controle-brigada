import { redirect } from "next/navigation";
import { exigirContexto } from "@/modulos/identidade/sessao";

/**
 * O desvio dos cinco endereços antigos de `/empresa` que viraram
 * `/configuracoes`. A sessão vem primeiro, como em todo desvio da casa: quem
 * não entrou vai para a entrada. Nada aqui vai ao banco: quem confere se a
 * pessoa vê a aba ou o cargo é a tela nova. O endereço novo sai do tradutor
 * do módulo, que não copia nada cru do antigo.
 */
export async function irParaConfiguracoes(
  novo: () => string | Promise<string>,
): Promise<never> {
  await exigirContexto();
  redirect(await novo());
}
