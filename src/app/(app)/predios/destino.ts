import { redirect } from "next/navigation";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  type EnderecoAntigoDePredios,
  enderecoNovoDePredios,
} from "@/modulos/predios/endereco";

/**
 * A Estrutura virou Prédios. Os endereços antigos continuam valendo (há links
 * em outras telas e em favoritos) e levam ao lugar novo.
 *
 * A sessão vem primeiro (regra da casa): sem ela, nada do endereço é lido.
 * Aqui nada vai ao banco; quem confere o que a pessoa pode é a página de
 * destino. O que veio no endereço passa pelo montador do módulo: id torto
 * some.
 */
export async function irParaPredios(
  antigo: () => Promise<EnderecoAntigoDePredios>,
  parametros?: Promise<Record<string, string | string[] | undefined>>,
): Promise<never> {
  await exigirContexto();
  redirect(enderecoNovoDePredios(await antigo(), await parametros));
}
