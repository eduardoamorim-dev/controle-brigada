"use server";

// Toda exportação daqui é um endereço público: cada uma tira a empresa da
// sessão, e o serviço confere a permissão e o alcance.

import { JaGravado } from "@/modulos/equipamentos/comum";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { avisoDaJanela } from "./consulta";
import * as operacoes from "./operacoes";

export type EstadoDoAviso<T = unknown> = EstadoDoFormulario & {
  /** O que a ação devolveu, quando deu certo. */
  feito?: T;
  /**
   * O primeiro envio desta chave já valeu e este era diferente: mostrar o erro,
   * trocar a chave e deixar a pessoa conferir.
   */
  jaGravado?: true;
};

// O aviso aparece também no Início, na ficha em Pessoas e no contador do menu
// (que mora no layout).
const PAGINA = ["/mural", "/painel", "/pessoas", { layout: "/(app)" }] as const;

function fazer<P extends object, T>(
  pedido: P,
  operacao: (ator: Ator, pedido: P, ip: string) => Promise<T>,
  aviso?: string,
) {
  return agir<EstadoDoAviso<T>>(PAGINA, async (ator, ip) => {
    if (typeof pedido !== "object" || pedido === null) {
      throw new RegraDeNegocio("Recarregue a página e tente de novo.");
    }
    try {
      return { feito: await operacao(ator, pedido, ip), aviso };
    } catch (erro) {
      if (!(erro instanceof JaGravado)) throw erro;
      return { erro: erro.message, jaGravado: true };
    }
  });
}

export async function criarAviso(
  pedido: Parameters<typeof operacoes.criarAviso>[1],
) {
  return fazer(pedido, operacoes.criarAviso, "Aviso publicado.");
}

export async function editarAviso(
  pedido: Parameters<typeof operacoes.editarAviso>[1],
) {
  return fazer(pedido, operacoes.editarAviso, "Aviso salvo.");
}

export async function arquivarAviso(pedido: { id: string }) {
  return fazer(pedido, operacoes.arquivarAviso, "Aviso arquivado.");
}

/**
 * O aviso para a janela. É ação, e não leitura da página pelo endereço: a busca
 * antecipada do Next não pode abrir aviso de ninguém. Só lê, sem revalidar.
 */
export async function abrirAviso(id: string) {
  const { ator } = await exigirContexto();
  return avisoDaJanela(ator, id);
}

/** Sem recado: a tela chama ao abrir o aviso. */
export async function marcarComoLido(pedido: { id: string; versao: number }) {
  return fazer(pedido, operacoes.marcarComoLido);
}
