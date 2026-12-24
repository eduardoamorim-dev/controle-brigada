"use server";

import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir } from "@/modulos/organizacoes/agir";
import { listarEtiquetas, marcarEtiquetasImpressas } from "./impressao";
import * as leitura from "./leitura";

// Tudo o que é exportado daqui é endereço público.

export type EstadoDasEtiquetas = EstadoDoFormulario & {
  marcadas?: number;
  /** Saíram de uso enquanto a folha era impressa. */
  retirados?: string[];
  /** O código mudou: imprimir de novo. */
  codigoMudou?: string[];
};

/** "Sim, saíram". `itens` é a lista {id, codigo} do que foi para o papel. */
export async function marcarImpressas(
  itens: {
    id: string;
    codigo: string;
  }[],
): Promise<EstadoDasEtiquetas> {
  return agir<EstadoDasEtiquetas>("/equipamentos", async (ator, ip) => ({
    ok: true,
    ...(await marcarEtiquetasImpressas(ator, itens, ip)),
  }));
}

export async function lerNaRonda(rondaId: string, codigoQr: string) {
  const { ator } = await exigirContexto();
  return leitura.lerNaRonda(ator, rondaId, codigoQr);
}

export async function buscarPorCodigo(texto: string, rondaId?: string) {
  const { ator } = await exigirContexto();
  return leitura.buscarPorCodigo(ator, texto, rondaId);
}

/** As etiquetas dos escolhidos, até 200, sem a lista de ids no endereço. */
export async function etiquetasDosEscolhidos(ids: string[]) {
  const { ator } = await exigirContexto();
  return listarEtiquetas(ator, { ids: Array.isArray(ids) ? ids : [] });
}
