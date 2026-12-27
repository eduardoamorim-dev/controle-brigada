"use server";

import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir } from "@/modulos/organizacoes/agir";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import type { FiltrosDeAuditoria } from "./catalogo";
import * as consulta from "./consulta";

// Tudo o que é exportado daqui é endereço público.

/** Do navegador só valem textos, com tamanho razoável. */
function lidos(filtros: FiltrosDeAuditoria): FiltrosDeAuditoria {
  return Object.fromEntries(
    Object.entries(filtros ?? {}).filter(
      ([, v]) => typeof v === "string" && v.length <= 200,
    ),
  );
}

/** Para a busca e o "Mostrar mais antigos". O recado volta em `erro`. */
export async function buscarAuditoria(filtros: FiltrosDeAuditoria) {
  const { ator } = await exigirContexto();
  try {
    return await consulta.listarAuditoria(ator, lidos(filtros));
  } catch (erro) {
    if (erro instanceof RegraDeNegocio) return { erro: erro.message };
    throw erro;
  }
}

export async function detalharRegistro(id: string) {
  const { ator } = await exigirContexto();
  return consulta.detalharRegistro(ator, String(id));
}

export type EstadoDaExportacao = EstadoDoFormulario &
  Partial<Awaited<ReturnType<typeof consulta.exportarRegistros>>>;

// A tela de hoje e a de Configurações, enquanto as duas existirem.
const AUDITORIA = ["/empresa/auditoria", "/configuracoes"] as const;

/**
 * Grava `auditoria.exportada` e devolve as linhas; a tela monta o arquivo com
 * as frases dela e `montarCsv`.
 */
export async function exportarAuditoria(
  filtros: FiltrosDeAuditoria,
): Promise<EstadoDaExportacao> {
  return agir<EstadoDaExportacao>(AUDITORIA, async (ator, ip) => ({
    ok: true,
    ...(await consulta.exportarRegistros(ator, lidos(filtros), ip)),
  }));
}
