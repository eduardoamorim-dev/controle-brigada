"use server";

// Toda exportação daqui é um endereço público: tira a empresa da sessão, e
// quem confere o freio, quem vê quem e a auditoria é `fichaDoBrigadista`.

import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { fichaDoBrigadista, MUITAS_FICHAS } from "./ficha";

export type FichaAberta = NonNullable<
  Awaited<ReturnType<typeof fichaDoBrigadista>>
>;

export type RespostaDaFicha =
  /**
   * `ficha` null: a pessoa não existe, é de outra empresa ou quem pede não a
   * vê. A resposta é a mesma nos três casos.
   */
  | { ok: true; ficha: FichaAberta | null }
  /** O freio: fichas demais em pouco tempo. A frase vem pronta, com a espera. */
  | { ok: false; mensagem: string };

/**
 * A ficha de uma pessoa, para a janela da lista de Pessoas. É uma ação, e não
 * uma página atrás de um link, de propósito: o Next busca páginas por
 * antecipação (ao desenhar a lista, ao passar o mouse), e cada busca gastaria
 * o freio e gravaria na auditoria "abriu a ficha" de quem ninguém abriu. Ação
 * só roda quando a tela chama.
 *
 * Não faz nada além de repassar: nenhuma leitura antes do freio, nenhuma
 * conferência própria de quem vê.
 */
export async function abrirFicha(membroId: string): Promise<RespostaDaFicha> {
  const { ator } = await exigirContexto();
  try {
    return {
      ok: true,
      ficha: await fichaDoBrigadista(ator, membroId, await ipDaRequisicao()),
    };
  } catch (erro) {
    // Só a recusa do freio vira resposta; outro erro segue como erro.
    if (!(erro instanceof RegraDeNegocio && erro.campo === MUITAS_FICHAS)) {
      throw erro;
    }
    return { ok: false, mensagem: erro.message };
  }
}
