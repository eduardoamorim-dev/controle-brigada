"use server";

import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { agir } from "@/modulos/organizacoes/agir";
import * as consulta from "./consulta";
import type {
  ArquivoDoRelatorio,
  FiltrosDoRelatorio,
  FolhaDoRelatorio,
  Relatorio,
} from "./tipos";

// Tudo o que é exportado daqui é endereço público.

export type EstadoDoRelatorio = EstadoDoFormulario &
  Partial<ArquivoDoRelatorio>;

// Onde aparece o registro da exportação: a Auditoria, no endereço de hoje e no
// de Configurações, enquanto as duas telas existirem.
const AUDITORIA = ["/empresa/auditoria", "/configuracoes"] as const;

export async function exportarRelatorio(
  qual: Relatorio,
  filtros: FiltrosDoRelatorio = {},
): Promise<EstadoDoRelatorio> {
  return agir<EstadoDoRelatorio>(AUDITORIA, async (ator, ip) => ({
    ok: true,
    // O serviço confere cada filtro e recusa o que não reconhece.
    ...(await consulta.exportarRelatorio(ator, qual, filtros, ip)),
  }));
}

export type EstadoDaFolha = EstadoDoFormulario & Partial<FolhaDoRelatorio>;

/**
 * O relatório para imprimir (o navegador salva em PDF). É ação, e não página
 * que lê ao abrir: cada chamada gasta o limite por hora e grava auditoria, e
 * abrir ou recarregar um endereço não pode fazer isso.
 */
export async function prepararFolha(
  qual: Relatorio,
  filtros: FiltrosDoRelatorio = {},
): Promise<EstadoDaFolha> {
  return agir<EstadoDaFolha>(AUDITORIA, async (ator, ip) => ({
    ok: true,
    ...(await consulta.folhaDoRelatorio(ator, qual, filtros, ip)),
  }));
}
