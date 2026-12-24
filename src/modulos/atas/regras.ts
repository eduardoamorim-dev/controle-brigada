import type { Data } from "@/modulos/equipamentos/regras";
import { contem, type Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, concessoesPara } from "@/modulos/organizacoes/pode";

// Quem vê, quem cuida e o que cada situação da ata deixa fazer, sem banco.
//
// PROVISÓRIO, até o dono confirmar (a opção conservadora em cada ponto):
// 1. a ata nasce rascunho. Quem cuida (brigada.atas no lugar dela) edita, põe
//    participantes e deliberações, e pode excluir o rascunho;
// 2. ao publicar, o título, o texto e as deliberações travam, a ata ganha o
//    número e os participantes podem assinar. A assinatura é da própria pessoa,
//    na conta dela, uma vez por versão, não se desfaz e guarda a versão do
//    texto que ela leu;
// 3. depois de publicada só se corrige com retificação: título e texto novos,
//    em versão nova. O que foi assinado fica guardado como era; quem assinou
//    antes aparece como "assinou a versão anterior" e é chamado a assinar de
//    novo. Deliberação não se retifica;
// 4. vê a ata publicada ou cancelada quem participa dela, quem é responsável
//    por uma deliberação dela, e quem tem brigada.ver ou brigada.atas no lugar.
//    Rascunho, só quem cuida. Quem assinou, só quem cuida vê; nome de outra
//    pessoa, só de quem já se vê em Pessoas;
// 5. deliberação: texto, responsável (pessoa da empresa), prazo e situação
//    aberta ou concluída, marcada por quem cuida ou pelo responsável;
// 6. o número é sequencial por empresa, dado na publicação, sem buraco: ata
//    cancelada continua com o dela;
// 7. sem anexo;
// 8. ata publicada não se apaga: cancela-se, e ela fica com as assinaturas.
//    Cancelar não se desfaz. Na cancelada não se assina nem se conclui nada;
// 9. depois de publicada, entra participante novo; quem já assinou não sai;
// 10. só se publica ata de reunião que já aconteceu, com ao menos um
//    participante;
// 11. a auditoria não leva título nem texto, que são texto livre;
// 12. a assinatura guarda o nome de quem assinou, como era na hora. Apagada a
//    conta da pessoa, ela sai da lista de participantes e a assinatura fica,
//    com esse nome, para quem cuida;
// 13. quem cuida das atas da empresa inteira tem uma folga sobre o teto de 12
//    meses da empresa: quem cuida de um prédio não trava a empresa;
// 14. o número sequencial é da empresa: quem participa de uma ata fica sabendo
//    quantas a empresa já publicou.

export const TITULO_MAXIMO = 120;
export const TEXTO_MAXIMO = 20_000;
export const DELIBERACAO_MAXIMA = 1_000;
/** O banco repete os três tamanhos acima em CHECK. */
export const PARTICIPANTES_POR_ATA = 200;
export const DELIBERACOES_POR_ATA = 50;
export const ATAS_POR_PAGINA = 50;
/** As que a pendência do Painel lista. */
export const PENDENTES_NA_LISTA = 5;

// Os tetos do que cresce. Nenhum fecha a porta de vez, salvo o último:
// - por pessoa (em 24 horas, em 12 meses e em rascunhos): uma pessoa só não
//   gasta o teto dos outros, nem num minuto nem aos poucos. O de 24 horas
//   conta as criações na auditoria: excluir o rascunho não devolve a vaga;
// - por empresa, em 12 meses: reabre sozinho com o tempo, e antes disso quem
//   cuida das atas da empresa inteira ainda tem a folga;
// - rascunhos: reabre publicando ou excluindo um. Cada rascunho se edita
//   até 200 vezes; depois publica-se ou faz-se outro;
// - versões (publicar e retificar) por pessoa, em 24 horas, e por ata. A ata
//   que chegou ao fim das retificações se cancela, e faz-se outra;
// - o total da empresa é o freio final. No ritmo máximo leva mais de 16 anos
//   para chegar nele, e aí só o suporte resolve: ata publicada não se apaga.
export const ATAS_POR_PESSOA_POR_DIA = 30;
export const ATAS_POR_PESSOA_POR_ANO = 300;
export const RASCUNHOS_POR_PESSOA = 20;
export const ATAS_POR_ANO = 600;
/**
 * Além das 600, só para quem cuida das atas da empresa inteira: quem cuida de
 * um prédio para nas 600 e não trava a empresa.
 */
export const FOLGA_DE_QUEM_CUIDA_DE_TUDO = 200;
export const RASCUNHOS_POR_EMPRESA = 200;
export const VERSOES_POR_PESSOA_POR_DIA = 60;
export const RETIFICACOES_POR_ATA = 20;
/** Cada edição grava uma linha de auditoria: o rascunho não se edita sem fim. */
export const EDICOES_POR_RASCUNHO = 200;
export const ATAS_POR_EMPRESA = 10_000;

export type SituacaoDaAta = "rascunho" | "publicada" | "cancelada";

const alcanca = (
  ator: Ator,
  permissao: "brigada.atas" | "brigada.ver",
  lugar: Lugar,
) => concessoesPara(ator, permissao).some((c) => contem(c, lugar));

/** Vê as pessoas da brigada no lugar da ata: é o que libera nome de gente. */
export const veABrigadaNa = (ator: Ator, lugar: Lugar): boolean =>
  alcanca(ator, "brigada.ver", lugar);

/** Cria, edita, publica, retifica e cancela as atas deste lugar. */
export const cuidaDasAtas = (ator: Ator, lugar: Lugar) =>
  alcanca(ator, "brigada.atas", lugar);

/** O que a pessoa é para uma ata, lido do banco. */
export type MeuPapel = {
  participo: boolean;
  /** Responsável por alguma deliberação dela. */
  respondo: boolean;
};

export function vejoAAta(
  ator: Ator,
  a: Lugar & { situacao: SituacaoDaAta },
  eu: MeuPapel,
): boolean {
  if (cuidaDasAtas(ator, a)) return true;
  if (a.situacao === "rascunho") return false;
  return eu.participo || eu.respondo || alcanca(ator, "brigada.ver", a);
}

/** "atual": assinou o que está escrito agora. "anterior": só uma versão velha. */
export type Assinou = "atual" | "anterior" | null;

export const assinou = (
  /** A maior versão que a pessoa assinou. */
  ultima: number | null | undefined,
  versaoDoTexto: number,
): Assinou =>
  ultima == null ? null : ultima >= versaoDoTexto ? "atual" : "anterior";

/** Falta a assinatura de quem participa de uma ata publicada. */
export const faltaAssinar = (
  a: { situacao: SituacaoDaAta; versaoDoTexto: number },
  participo: boolean,
  ultima: number | null | undefined,
) =>
  participo &&
  a.situacao === "publicada" &&
  assinou(ultima, a.versaoDoTexto) !== "atual";

/** Reunião que ainda não aconteceu não tem ata para assinar. */
export const jaAconteceu = (data: Data, hoje: Data) => data <= hoje;

// O que não se vê: espaços, controles, os de formatação (largura zero) e os que
// o Unicode manda ignorar.
const INVISIVEIS = /[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

export const letrasVisiveis = (v: string) => v.replace(INVISIVEIS, "").length;

/**
 * Tira os que invertem a ordem do que se lê na tela. Os outros de formatação
 * ficam: emojis compostos dependem deles.
 */
export const semDirecao = (v: string) => v.replace(/\p{Bidi_Control}/gu, "");

/**
 * Uma linha só: sem os de direção, e com espaços e quebras de linha juntados
 * num espaço.
 */
export const linha = (v: unknown) =>
  typeof v === "string" ? semDirecao(v).replace(/\s+/gu, " ").trim() : "";

/** Várias linhas: sem os de direção, com a quebra de linha de um jeito só. */
export const paragrafos = (v: unknown) =>
  typeof v === "string" ? semDirecao(v.replace(/\r\n?/g, "\n")).trim() : "";

/** Controle que não é quebra de linha nem tabulação. */
export const temControleNoTexto = (v: string) =>
  /\p{Cc}/u.test(v.replace(/[\n\t]/g, " "));
