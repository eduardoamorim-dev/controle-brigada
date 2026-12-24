// Os filtros que vão no endereço. O texto da busca não vai.

import type { Filtros } from "@/modulos/equipamentos/consulta";
import { SITUACOES, SITUACOES_DE_PRAZO } from "@/modulos/equipamentos/regras";

export const NOMES = {
  unidadeId: "unidade",
  edificacaoId: "edificacao",
  localId: "local",
  situacao: "situacao",
  prazo: "prazo",
} as const;

type Busca = Record<string, string | string[] | undefined>;

export function filtrosDe(busca: Busca): Filtros {
  const um = (nome: string) => {
    const v = busca[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  return {
    unidadeId: um(NOMES.unidadeId),
    edificacaoId: um(NOMES.edificacaoId),
    localId: um(NOMES.localId),
    situacao: SITUACOES.find((s) => s === um(NOMES.situacao)),
    prazo: SITUACOES_DE_PRAZO.find((s) => s === um(NOMES.prazo)),
  };
}

export function enderecoComFiltros(base: string, filtros: Filtros): string {
  const partes = new URLSearchParams();
  for (const [campo, nome] of Object.entries(NOMES)) {
    const v = filtros[campo as keyof typeof NOMES];
    if (v) partes.set(nome, v);
  }
  const q = partes.toString();
  return q ? `${base}?${q}` : base;
}
