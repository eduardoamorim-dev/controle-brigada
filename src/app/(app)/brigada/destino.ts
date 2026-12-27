import { redirect } from "next/navigation";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  enderecoDePessoas,
  lerEstadoDePessoas,
} from "@/modulos/organizacoes/endereco-de-pessoas";
import { podeAbrirPessoas } from "@/modulos/organizacoes/pessoas";

/**
 * "Brigada por lugar" virou a aba "Brigada" da lista de Pessoas. Os endereços
 * antigos continuam valendo: levam à lista, com o mesmo recorte.
 *
 * A sessão vem primeiro (regra da casa) e nada aqui vai ao banco. Quem não
 * abre Pessoas (o brigadista que só via os próprios cargos) vai para o
 * Perfil, que mostra "Seus cargos".
 *
 * O que veio do endereço antigo passa pelo leitor do módulo antes de virar
 * endereço novo: id torto some, e a busca perde os algarismos.
 */
export async function irParaPessoas(
  parametros: Record<string, string | string[] | undefined> = {},
): Promise<never> {
  const { ator } = await exigirContexto();
  if (!podeAbrirPessoas(ator)) redirect("/perfil");
  redirect(
    enderecoDePessoas({
      ...lerEstadoDePessoas(parametros),
      aba: "brigada",
      pagina: 0,
    }),
  );
}
