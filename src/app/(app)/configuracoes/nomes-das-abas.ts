import type { AbaDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";

// Os nomes das três abas de Configurações, num arquivo sem "use client": a
// faixa (do navegador) e as abas (do servidor) leem daqui.

export const NOME_DA_ABA: Record<AbaDeConfiguracoes, string> = {
  empresa: "Empresa",
  cargos: "Cargos e permissões",
  auditoria: "Auditoria",
};

/**
 * O título da página `/configuracoes`. Com mais de uma aba é "Configurações",
 * e a faixa diz em qual se está. Com uma aba só a faixa não aparece: o título
 * é o nome dela, senão quem só vê a Auditoria leria "Configurações" e nada
 * diria onde está.
 */
export const tituloDeConfiguracoes = (abas: AbaDeConfiguracoes[]) =>
  abas.length === 1 ? NOME_DA_ABA[abas[0]] : "Configurações";
