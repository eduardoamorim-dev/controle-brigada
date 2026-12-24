"use server";

// Toda exportação daqui é um endereço público: cada uma tira a empresa da
// sessão, e o serviço confere a permissão e o alcance.

import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import * as consulta from "./consulta";
import * as distribuicao from "./distribuicao";
import { enviarFoto as enviar } from "./fotos";
import {
  JaInspecionado,
  type PedidoDeInspecao,
  salvarInspecao as salvar,
} from "./inspecao";
import * as justificativas from "./justificativas";
import * as modelos from "./modelos";
import * as ncs from "./ncs";
import * as pendencias from "./pendencias";
import * as planejamento from "./planejamento";
import { BYTES_DA_FOTO } from "./regras";

export type EstadoDaRonda<T = unknown> = EstadoDoFormulario & {
  /** O que a ação devolveu, quando deu certo. */
  feito?: T;
  /** Vem com `campos.ronda_fechada`, se há onde salvar no mês novo. */
  rondaNova?: { id: string; mes: string };
  /** Vem com `campos.ja_inspecionado`: a inspeção que vale. */
  inspecaoId?: string;
};

const PAGINA = "/rondas";

/** `objeto`: o que veio do navegador tem de ser um objeto. */
function fazer<P extends object, T>(
  pedido: P,
  operacao: (ator: Ator, pedido: P, ip: string) => Promise<T>,
  aviso?: string,
) {
  return agir<EstadoDaRonda<T>>(PAGINA, async (ator, ip) => {
    if (typeof pedido !== "object" || pedido === null) {
      throw new RegraDeNegocio("Recarregue a página e tente de novo.");
    }
    return { feito: await operacao(ator, pedido, ip), aviso };
  });
}

type De<F> = F extends (ator: Ator, pedido: infer P, ip: string) => unknown
  ? P
  : never;

export async function criarProgramacoes(pedido: Record<string, unknown>) {
  return fazer(pedido, planejamento.criarProgramacoes);
}

export async function mudarProgramacao(
  pedido: De<typeof planejamento.mudarProgramacao>,
) {
  return fazer(pedido, planejamento.mudarProgramacao, "Programação salva.");
}

export async function pararProgramacao(pedido: { id: string }) {
  return fazer(pedido, planejamento.pararProgramacao, "Programação parada.");
}

export async function distribuir(pedido: De<typeof distribuicao.distribuir>) {
  return fazer(pedido, distribuicao.distribuir, "Distribuição salva.");
}

export async function pegarPavimento(
  pedido: De<typeof distribuicao.pegarPavimento>,
) {
  return fazer(pedido, distribuicao.pegarPavimento);
}

export async function deixarPavimento(
  pedido: De<typeof distribuicao.deixarPavimento>,
) {
  return fazer(pedido, distribuicao.deixarPavimento);
}

/** Na recusa por ronda fechada, diz qual é a do mês novo. */
async function comRondaNova<T>(
  estado: EstadoDaRonda<T>,
  equipamentoId: unknown,
): Promise<EstadoDaRonda<T>> {
  if (!estado.campos?.ronda_fechada) return estado;
  const { ator } = await exigirContexto();
  const nova = await consulta.rondaAbertaDe(ator, String(equipamentoId));
  return nova ? { ...estado, rondaNova: nova } : estado;
}

/**
 * Recusas que a tela distingue, em `campos`: `ja_inspecionado`,
 * `saiu_da_ronda`, `ronda_fechada` e `ja_gravada`.
 */
export async function salvarInspecao(pedido: PedidoDeInspecao) {
  let inspecaoId: string | undefined;
  const estado = await fazer(pedido, async (ator, p, ip) => {
    try {
      return await salvar(ator, p, ip);
    } catch (erro) {
      if (erro instanceof JaInspecionado) inspecaoId = erro.inspecaoId;
      throw erro;
    }
  });
  return comRondaNova(
    inspecaoId ? { ...estado, inspecaoId } : estado,
    pedido?.equipamentoId,
  );
}

export async function registrarSemAcesso(
  pedido: De<typeof justificativas.registrarSemAcesso>,
) {
  return comRondaNova(
    await fazer(pedido, justificativas.registrarSemAcesso),
    pedido?.equipamentoId,
  );
}

export async function responderJustificativa(
  pedido: De<typeof justificativas.responderJustificativa>,
) {
  return fazer(pedido, justificativas.responderJustificativa);
}

/** Campos: `equipamentoId`, `foto` (arquivo), `daGaleria`. */
export async function enviarFoto(formulario: FormData) {
  return agir<EstadoDaRonda<{ id: string }>>(PAGINA, async (ator) => {
    const arquivo = formulario.get("foto");
    if (!(arquivo instanceof File)) {
      throw new RegraDeNegocio("Tire uma foto.", "foto");
    }
    // Antes de ler os bytes para a memória.
    if (arquivo.size > BYTES_DA_FOTO) {
      throw new RegraDeNegocio("Esta foto é grande demais. Tire outra.");
    }
    return {
      feito: await enviar(ator, {
        equipamentoId: formulario.get("equipamentoId"),
        dados: Buffer.from(await arquivo.arrayBuffer()),
        daGaleria: formulario.get("daGaleria") === "sim",
      }),
    };
  });
}

export async function abrirNaoConformidade(
  pedido: De<typeof ncs.abrirNaoConformidade>,
) {
  return fazer(pedido, ncs.abrirNaoConformidade);
}

export async function avisarEtiquetaErrada(
  pedido: De<typeof ncs.avisarEtiquetaErrada>,
) {
  return fazer(pedido, ncs.avisarEtiquetaErrada);
}

export async function definirResponsavel(
  pedido: De<typeof ncs.definirResponsavel>,
) {
  return fazer(pedido, ncs.definirResponsavel);
}

export async function registrarAndamento(
  pedido: De<typeof ncs.registrarAndamento>,
) {
  return fazer(pedido, ncs.registrarAndamento, "Andamento registrado.");
}

export async function mudarGravidade(pedido: De<typeof ncs.mudarGravidade>) {
  return fazer(pedido, ncs.mudarGravidade);
}

export async function mudarPrazo(pedido: De<typeof ncs.mudarPrazo>) {
  return fazer(pedido, ncs.mudarPrazo);
}

export async function concluirNaoConformidade(pedido: De<typeof ncs.concluir>) {
  return fazer(pedido, ncs.concluir);
}

export async function reabrirNaoConformidade(pedido: De<typeof ncs.reabrir>) {
  return fazer(pedido, ncs.reabrir);
}

export async function abrirDaInspecao(
  pedido: De<typeof pendencias.abrirDaInspecao>,
) {
  return fazer(pedido, pendencias.abrirDaInspecao);
}

export async function dispensarFalha(
  pedido: De<typeof pendencias.dispensarFalha>,
) {
  return fazer(pedido, pendencias.dispensarFalha);
}

export async function salvarRascunhoDoChecklist(
  pedido: Parameters<typeof modelos.salvarRascunho>[1],
) {
  return fazer(pedido, modelos.salvarRascunho);
}

export async function descartarRascunhoDoChecklist(
  pedido: Parameters<typeof modelos.descartarRascunho>[1],
) {
  return fazer(pedido, modelos.descartarRascunho);
}

export async function voltarAoPadraoDoChecklist(
  pedido: Parameters<typeof modelos.voltarAoPadrao>[1],
) {
  return fazer(pedido, modelos.voltarAoPadrao);
}

export async function publicarChecklist(pedido: De<typeof modelos.publicar>) {
  return fazer(pedido, modelos.publicar);
}

// Leituras sob demanda.

export async function progressoDaRonda(rondaId: string) {
  const { ator } = await exigirContexto();
  return consulta.progressoDaRonda(ator, rondaId);
}

export async function telaDeInspecao(rondaId: string, equipamentoId: string) {
  const { ator } = await exigirContexto();
  return consulta.telaDeInspecao(ator, rondaId, equipamentoId);
}

export async function esperandoVoce(rondaId: string) {
  const { ator } = await exigirContexto();
  return consulta.esperandoVoce(ator, rondaId);
}

/**
 * A busca não vai no endereço, e "Mostrar mais" pede a página seguinte. Os
 * itens vão sem o id do responsável: levam `temResponsavel`, e o nome para quem
 * pode vê-lo. Os ids vão só em `opcoes.responsaveis`, que o filtro usa, e só os
 * de quem a pessoa pode ver.
 */
export async function listarMaisNaoConformidades(
  filtros: Parameters<typeof consulta.listarNaoConformidades>[1],
  pagina = 0,
) {
  const { ator } = await exigirContexto();
  const lista = await consulta.listarNaoConformidades(ator, {
    ...filtros,
    pagina: Number(pagina),
  });
  return {
    ...lista,
    itens: lista.itens.map(({ responsavelId: _, ...item }) => item),
  };
}
