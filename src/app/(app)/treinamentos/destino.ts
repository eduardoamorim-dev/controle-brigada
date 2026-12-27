import { redirect } from "next/navigation";
import { exigirContexto } from "@/modulos/identidade/sessao";

/**
 * Vencimentos virou aba e Tipos virou janela. Os endereços antigos continuam
 * valendo (o Início, a ficha da pessoa e favoritos apontam para eles).
 *
 * A sessão vem primeiro (regra da casa): sem ela, nada do endereço é lido.
 * Aqui nada vai ao banco; quem confere o que a pessoa pode é a página de
 * destino.
 */
export async function irParaTreinamentos(
  endereco: (
    parametros: Record<string, string | string[] | undefined>,
  ) => string,
  parametros?: Promise<Record<string, string | string[] | undefined>>,
): Promise<never> {
  await exigirContexto();
  redirect(endereco((await parametros) ?? {}));
}
