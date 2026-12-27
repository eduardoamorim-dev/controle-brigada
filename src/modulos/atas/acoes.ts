"use server";

// Toda exportação daqui é um endereço público: cada uma tira a empresa da
// sessão, e o serviço confere a permissão e o alcance.

import { JaGravado } from "@/modulos/equipamentos/comum";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { agir } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import * as operacoes from "./operacoes";

export type EstadoDaAta<T = unknown> = EstadoDoFormulario & {
  /** O que a ação devolveu, quando deu certo. */
  feito?: T;
  /**
   * O primeiro envio desta chave já valeu e este era diferente: mostrar o erro,
   * trocar a chave e deixar a pessoa conferir.
   */
  jaGravado?: true;
};

// O que a ata muda aparece também no Início, nos Alertas, na ficha em Pessoas e
// no menu (que mora no layout).
const PAGINA = [
  "/atas",
  "/painel",
  "/alertas",
  "/pessoas",
  { layout: "/(app)" },
] as const;

function fazer<P extends object, T>(
  pedido: P,
  operacao: (ator: Ator, pedido: P, ip: string) => Promise<T>,
  aviso?: string,
) {
  return agir<EstadoDaAta<T>>(PAGINA, async (ator, ip) => {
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

export async function criarAta(
  pedido: Parameters<typeof operacoes.criarAta>[1],
) {
  return fazer(pedido, operacoes.criarAta, "Rascunho salvo.");
}

export async function editarAta(
  pedido: Parameters<typeof operacoes.editarAta>[1],
) {
  return fazer(pedido, operacoes.editarAta, "Rascunho salvo.");
}

export async function excluirAta(pedido: { id: string }) {
  return fazer(pedido, operacoes.excluirAta, "Rascunho excluído.");
}

export async function publicarAta(pedido: { id: string; versao: number }) {
  return fazer(pedido, operacoes.publicarAta, "Ata publicada.");
}

export async function retificarAta(
  pedido: Parameters<typeof operacoes.retificarAta>[1],
) {
  return fazer(pedido, operacoes.retificarAta, "Ata retificada.");
}

export async function mudarParticipantes(
  pedido: Parameters<typeof operacoes.mudarParticipantes>[1],
) {
  return fazer(pedido, operacoes.mudarParticipantes, "Participantes salvos.");
}

export async function cancelarAta(pedido: { id: string }) {
  return fazer(pedido, operacoes.cancelarAta, "Ata cancelada.");
}

export async function assinarAta(pedido: {
  id: string;
  versaoDoTexto: number;
}) {
  return fazer(pedido, operacoes.assinarAta, "Ata assinada.");
}

export async function concluirDeliberacao(pedido: {
  id: string;
  concluida: boolean;
}) {
  return fazer(pedido, operacoes.concluirDeliberacao);
}
