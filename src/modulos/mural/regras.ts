import type { Data } from "@/modulos/equipamentos/regras";
import { contem, type Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, concessoesPara } from "@/modulos/organizacoes/pode";

// Quem vê e quem cuida de um aviso, sem banco.
//
// PROVISÓRIO, até o dono confirmar:
// - vê o aviso quem tem qualquer cargo que vale no lugar dele, dentro dele ou
//   num lugar maior, sem permissão a mais;
// - publicar, editar e arquivar pedem brigada.mural no lugar do aviso;
// - quantos leram, quem cuida vê; quem leu, só com brigada.ver no lugar;
// - "li" é da própria pessoa e não se desfaz. Vale para o que ela viu: mudou o
//   título ou o texto, o aviso volta a não lido, e quem cuida vê quem só leu
//   antes da edição. Mudar prioridade, validade ou lugar não desfaz;
// - quem não cuida só alcança o vigente, também para agir;
// - até 500 avisos ativos (arquivar libera vaga), 30 publicações por pessoa por
//   dia e 20.000 no total, que é o freio final: aviso não se apaga;
// - título ou texto mudam até a 200ª versão: cada mudança relida é uma linha;
// - arquivar não se desfaz;
// - a auditoria não leva título nem texto, que são texto livre;
// - sem anexo, imagem nem aviso patrocinado.

export const TITULO_MAXIMO = 120;
export const TEXTO_MAXIMO = 4_000;
export const AVISOS_POR_PAGINA = 50;
/** O banco repete os dois tamanhos acima em CHECK. */
export const AVISOS_ATIVOS = 500;
export const AVISOS_POR_PESSOA_POR_DIA = 30;
export const AVISOS_NO_TOTAL = 20_000;
export const EDICOES_DE_TEXTO = 200;
/** Os importantes por ler que a pendência lista. */
export const PENDENTES_NA_LISTA = 5;

export const PRIORIDADES = ["normal", "importante"] as const;
export type Prioridade = (typeof PRIORIDADES)[number];

/**
 * O lugar do aviso alcança algum cargo da pessoa, ou está dentro de um. Recebe
 * os lugares dos cargos, e não as concessões do ator: nelas entram as
 * permissões avulsas, que não são cargo.
 */
export const estaNoMuralDe = (cargos: readonly Lugar[], lugar: Lugar) =>
  cargos.some((c) => contem(lugar, c) || contem(c, lugar));

export const cuidaDoMural = (ator: Ator, lugar: Lugar) =>
  concessoesPara(ator, "brigada.mural").some((c) => contem(c, lugar));

export const veQuemLeu = (ator: Ator, lugar: Lugar) =>
  concessoesPara(ator, "brigada.ver").some((c) => contem(c, lugar));

export type SituacaoDoAviso =
  | "programado"
  | "vigente"
  | "vencido"
  | "arquivado";

export function situacaoDoAviso(
  a: { valeDe: Data; valeAte: Data | null; arquivado: boolean },
  hoje: Data,
): SituacaoDoAviso {
  if (a.arquivado) return "arquivado";
  if (a.valeDe > hoje) return "programado";
  return a.valeAte && a.valeAte < hoje ? "vencido" : "vigente";
}

// O que não se vê: espaços, controles, os de formatação (largura zero) e os que
// o Unicode manda ignorar.
const INVISIVEIS = /[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

export const letrasVisiveis = (v: string) => v.replace(INVISIVEIS, "").length;

/**
 * Tira os que invertem a ordem do que se lê na tela. Os outros de formatação
 * ficam: emojis compostos dependem deles.
 */
export const semDirecao = (v: string) => v.replace(/\p{Bidi_Control}/gu, "");
