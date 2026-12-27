import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { ehCodigoDoQr } from "./endereco";

/**
 * Para onde a etiqueta lida leva quem pode ver a ficha: a lista de
 * Equipamentos com o equipamento aberto na janela, e o código do QR junto
 * (`etiqueta=`), para "Inspecionar agora" ser o primeiro botão.
 *
 * É o endereço FINAL, o mesmo a que o endereço antigo da ficha
 * (`/equipamentos/<tipo>/<id>?etiqueta=`) desviava. Quem entra pela etiqueta
 * é mandado por um `redirect` de ação, que busca o destino no servidor: um
 * destino que desvia de novo deixaria o navegador no endereço intermediário
 * (ver `destinoDepoisDeEntrar`). Por isso a leitura devolve este, direto.
 *
 * Sem banco. O código só entra se for um código de QR: nada de fora vira
 * pedaço de endereço.
 */
export function enderecoDaFichaPelaEtiqueta(
  equipamentoId: string,
  codigoQr?: string | null,
): string {
  const lista = enderecoDaLista({ item: equipamentoId });
  if (!ehCodigoDoQr(codigoQr)) return lista;
  return `${lista}${lista.includes("?") ? "&" : "?"}etiqueta=${encodeURIComponent(codigoQr)}`;
}
