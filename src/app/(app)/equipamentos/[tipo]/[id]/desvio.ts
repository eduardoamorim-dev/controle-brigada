import { redirect } from "next/navigation";
import {
  enderecoDaLista,
  LISTA_SEM_FILTRO,
} from "@/modulos/equipamentos/endereco-da-lista";
import { ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import { exigirContexto } from "@/modulos/identidade/sessao";

type Parametros = Record<string, string | string[] | undefined>;

/**
 * O endereço antigo da ficha leva à lista, com o equipamento aberto na janela.
 *
 * A sessão vem primeiro (regra da casa, como nos desvios da Brigada): quem não
 * entrou vai para a entrada sem saber para onde este endereço levaria. Nada
 * aqui vai ao banco: a permissão e o alcance são conferidos em /equipamentos,
 * que é quem lê o equipamento. O id só entra no endereço novo; se não for um
 * id, a lista o ignora e abre sem janela.
 */
export async function irParaAJanela(
  parametros: Promise<{ id: string }>,
  busca: Promise<Parametros>,
): Promise<never> {
  await exigirContexto();
  const { id } = await parametros;
  // Veio de uma etiqueta: o código do QR segue junto, para "Inspecionar
  // agora" continuar sendo o primeiro botão.
  const lido = (await busca).etiqueta;
  const lista = enderecoDaLista({ ...LISTA_SEM_FILTRO, item: id });
  redirect(
    ehCodigoDoQr(lido)
      ? `${lista}${lista.includes("?") ? "&" : "?"}etiqueta=${encodeURIComponent(lido)}`
      : lista,
  );
}
