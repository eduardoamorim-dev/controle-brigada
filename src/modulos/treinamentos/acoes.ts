"use server";

// Toda exportação daqui é um endereço público: cada uma tira a empresa da
// sessão, e o serviço confere a permissão e o alcance.

import { JaGravado } from "@/modulos/equipamentos/comum";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { agir } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import * as operacoes from "./operacoes";

export type EstadoDoTreinamento<T = unknown> = EstadoDoFormulario & {
  /** O que a ação devolveu, quando deu certo. */
  feito?: T;
  /**
   * O primeiro envio desta chave já valeu e este era diferente: mostrar o erro,
   * trocar a chave e deixar a pessoa conferir.
   */
  jaGravado?: true;
};

// A turma e a presença viram certificado, que aparece também em Pessoas, no
// Início e nos Alertas.
const PAGINA = ["/treinamentos", "/pessoas", "/painel", "/alertas"] as const;

function fazer<P extends object, T>(
  pedido: P,
  operacao: (ator: Ator, pedido: P, ip: string) => Promise<T>,
  aviso: string,
) {
  return agir<EstadoDoTreinamento<T>>(PAGINA, async (ator, ip) => {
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

export async function criarTipo(pedido: operacoes.DadosDoTipo) {
  return fazer(pedido, operacoes.criarTipo, "Tipo criado.");
}

export async function editarTipo(
  pedido: Parameters<typeof operacoes.editarTipo>[1],
) {
  return fazer(pedido, operacoes.editarTipo, "Tipo salvo.");
}

export async function criarTreinamento(
  pedido: Parameters<typeof operacoes.criarTreinamento>[1],
) {
  return fazer(pedido, operacoes.criarTreinamento, "Treinamento criado.");
}

export async function editarTreinamento(
  pedido: Parameters<typeof operacoes.editarTreinamento>[1],
) {
  return fazer(pedido, operacoes.editarTreinamento, "Treinamento salvo.");
}

export async function mudarParticipantes(
  pedido: Parameters<typeof operacoes.mudarParticipantes>[1],
) {
  return fazer(pedido, operacoes.mudarParticipantes, "Lista salva.");
}

export async function marcarPresenca(
  pedido: Parameters<typeof operacoes.marcarPresenca>[1],
) {
  return fazer(pedido, operacoes.marcarPresenca, "Presença marcada.");
}

export async function confirmarPresenca(pedido: { id: string }) {
  return fazer(pedido, operacoes.confirmarPresenca, "Presença confirmada.");
}

export async function fecharTreinamento(pedido: { id: string }) {
  return fazer(pedido, operacoes.fecharTreinamento, "Treinamento fechado.");
}

export async function cancelarTreinamento(pedido: { id: string }) {
  return fazer(pedido, operacoes.cancelarTreinamento, "Treinamento cancelado.");
}
