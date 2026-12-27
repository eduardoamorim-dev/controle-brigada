import { podeVerAuditoria } from "@/modulos/auditoria/catalogo";
import {
  ABAS_DE_CONFIGURACOES,
  type AbaDeConfiguracoes,
} from "./endereco-de-configuracoes";
import { type Ator, pode } from "./pode";

// Quais abas de `/configuracoes` a pessoa vê. Uma função só, para a página, os
// desvios dos endereços antigos e o menu: três cópias da regra acabariam
// diferentes.
//
// As regras são as de cada página de antes, todas na empresa INTEIRA (o `{}`
// de `pode`: sem ele, a permissão num prédio bastaria).

const VE: Record<AbaDeConfiguracoes, (ator: Ator) => boolean> = {
  empresa: (ator) => pode(ator, "empresa.dados", {}),
  cargos: (ator) => pode(ator, "empresa.cargos", {}),
  auditoria: podeVerAuditoria,
};

export function abasDeConfiguracoes(ator: Ator) {
  const abas = ABAS_DE_CONFIGURACOES.filter((aba) => VE[aba](ator));
  /** Null: nenhuma, não abre `/configuracoes`. */
  const primeira = abas[0] ?? null;
  return {
    abas,
    primeira,
    /** A pedida, se a pessoa a vê; senão a primeira que pode. */
    mostrar: (pedida: AbaDeConfiguracoes) =>
      abas.includes(pedida) ? pedida : primeira,
  };
}
