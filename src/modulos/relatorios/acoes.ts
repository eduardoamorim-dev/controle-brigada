"use server";

import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { agir } from "@/modulos/organizacoes/agir";
import * as consulta from "./consulta";
import type {
  ArquivoDoRelatorio,
  FiltrosDoRelatorio,
  Relatorio,
} from "./tipos";

// Tudo o que é exportado daqui é endereço público.

export type EstadoDoRelatorio = EstadoDoFormulario &
  Partial<ArquivoDoRelatorio>;

export async function exportarRelatorio(
  qual: Relatorio,
  filtros: FiltrosDoRelatorio = {},
): Promise<EstadoDoRelatorio> {
  return agir<EstadoDoRelatorio>("/empresa/auditoria", async (ator, ip) => ({
    ok: true,
    // O serviço confere cada filtro e recusa o que não reconhece.
    ...(await consulta.exportarRelatorio(ator, qual, filtros, ip)),
  }));
}
