"use server";

// Toda exportação daqui é um endereço público: cada uma tira a empresa da
// sessão, e o serviço confere a permissão e o alcance.

import { revalidatePath } from "next/cache";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto, obterSessao } from "@/modulos/identidade/sessao";
import { agir } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  EMPRESA_SUSPENSA_NO_APARELHO,
  RegraDeNegocio,
} from "@/modulos/organizacoes/regra";
import { acessoAEmpresa } from "@/modulos/organizacoes/servico";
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
import {
  chaveLocalDe,
  pacoteDoPavimento as montarPacote,
  PACOTE_VENCIDO,
  type RecusaDaFila,
  type Recusada,
  recusaDaFila,
} from "./pacote";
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
// As ações de não-conformidade: a lista e a janela são a mesma página, e a
// ronda também mostra o que foi aberto e tratado.
const DAS_NCS = ["/nao-conformidades", PAGINA] as const;

/** `objeto`: o que veio do navegador tem de ser um objeto. */
function fazer<P extends object, T>(
  pedido: P,
  operacao: (ator: Ator, pedido: P, ip: string) => Promise<T>,
  aviso?: string,
  pagina: string | readonly string[] = PAGINA,
) {
  return agir<EstadoDaRonda<T>>(pagina, async (ator, ip) => {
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
      // Código só da fila. Na tela com sinal continua a frase de sempre, em
      // `erro`: como campo ela não apareceria.
      if (erro instanceof RegraDeNegocio && erro.campo === "id_recusado") {
        throw new RegraDeNegocio(erro.message);
      }
      throw erro;
    }
  });
  return comRondaNova(
    inspecaoId ? { ...estado, inspecaoId } : estado,
    pedido?.equipamentoId,
  );
}

export type RespostaDaFila<T> =
  | { feito: T }
  | (Recusada & { rondaNova?: { id: string; mes: string } });

/**
 * Para o que roda com o aparelho voltando do lugar sem sinal: nunca
 * redireciona, e toda recusa esperada volta com um código. Falha de rede ou
 * erro do servidor continuam sendo exceção: aí a fila tenta de novo.
 */
async function semRedirecionar<T>(
  operacao: (ator: Ator, ip: string) => Promise<T>,
): Promise<RespostaDaFila<T>> {
  const sessao = await obterSessao();
  // Senha provisória ainda por trocar: também é "entre de novo".
  if (!sessao || sessao.user.trocarSenha) {
    return {
      recusa: "sessao_vencida",
      erro: "Entre de novo para continuar. O que está guardado neste aparelho não se perde.",
    };
  }
  const acesso = await acessoAEmpresa(sessao.user.id);
  // Código próprio: não é recusa da inspeção, que continua boa. A fila tem de
  // PARAR, e não marcar o item como recusado.
  if (acesso.situacao === "suspensa") {
    return { recusa: "empresa_suspensa", erro: EMPRESA_SUSPENSA_NO_APARELHO };
  }
  if (acesso.situacao === "sem_empresa") {
    return { recusa: "sem_permissao", erro: "Você não tem acesso a isto." };
  }
  try {
    return {
      feito: await operacao(acesso.contexto.ator, await ipDaRequisicao()),
    };
  } catch (erro) {
    const recusada = recusaDaFila(erro);
    if (!recusada) throw erro;
    return recusada;
  }
}

/**
 * O pavimento inteiro, para guardar no aparelho antes de descer (pacote.ts).
 * Só o que a pessoa pode inspecionar ali; nenhum nome de pessoa.
 */
export async function pacoteDoPavimento(rondaId: string, pavimentoId: string) {
  return semRedirecionar((ator) => montarPacote(ator, rondaId, pavimentoId));
}

/**
 * DE QUEM é a sessão de agora, pelo texto opaco que o aparelho já guarda (a
 * `chaveLocal`: um resumo com o segredo do servidor, de que não se volta à
 * pessoa nem à empresa). É a pergunta da aba que ficou parada numa página
 * antiga: "ainda é a minha conta que está aberta?". Ver se há cookie não
 * basta, porque outra conta pode ter entrado em outra aba.
 *
 * Nunca redireciona (a aba parada tem de ficar onde está) e passa pelas
 * mesmas conferências das outras ações do aparelho: sessão, senha provisória
 * e acesso à empresa. Só sai a chave, ou o código da recusa; nenhuma frase,
 * nenhum id. Por ser ação, vai por POST e a resposta não fica em cache.
 */
export async function contaDaSessao(): Promise<
  { chave: string } | { recusa: RecusaDaFila }
> {
  const resposta = await semRedirecionar(async (ator) => chaveLocalDe(ator));
  return "feito" in resposta
    ? { chave: resposta.feito }
    : { recusa: resposta.recusa };
}

/**
 * A inspeção guardada no aparelho, enviada na volta. O pedido é o mesmo de
 * `salvarInspecao`, com `pacote`, e tem de vir igual a cada tentativa.
 */
export async function enviarDaFila(
  pedido: PedidoDeInspecao,
  /**
   * A hora do aparelho neste envio (ISO). Com ela e o `feitaEm` do pedido o
   * servidor calcula quando a inspeção foi feita. Sem ela, vale a da chegada.
   */
  agoraDoAparelho?: string,
): Promise<RespostaDaFila<Awaited<ReturnType<typeof salvar>>>> {
  let rondaNova: Awaited<ReturnType<typeof consulta.rondaAbertaDe>> = null;
  const resposta = await semRedirecionar(async (ator, ip) => {
    if (typeof pedido !== "object" || pedido === null) {
      throw new RegraDeNegocio("Recarregue a página e tente de novo.");
    }
    // O que saiu da fila sempre diz de qual pacote veio.
    if (!pedido.pacote) {
      throw new RegraDeNegocio(PACOTE_VENCIDO, "pacote_vencido");
    }
    try {
      const salva = await salvar(ator, pedido, ip, agoraDoAparelho);
      revalidatePath(PAGINA);
      return salva;
    } catch (erro) {
      // Com o ator que já está aqui: buscar a sessão de novo redirecionaria.
      if (erro instanceof RegraDeNegocio && erro.campo === "ronda_fechada") {
        rondaNova = await consulta.rondaAbertaDe(
          ator,
          String(pedido.equipamentoId),
        );
      }
      throw erro;
    }
  });
  return "recusa" in resposta && rondaNova
    ? { ...resposta, rondaNova }
    : resposta;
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
  return fazer(pedido, ncs.definirResponsavel, undefined, DAS_NCS);
}

export async function registrarAndamento(
  pedido: De<typeof ncs.registrarAndamento>,
) {
  return fazer(
    pedido,
    ncs.registrarAndamento,
    "Andamento registrado.",
    DAS_NCS,
  );
}

export async function mudarGravidade(pedido: De<typeof ncs.mudarGravidade>) {
  return fazer(pedido, ncs.mudarGravidade, undefined, DAS_NCS);
}

export async function mudarPrazo(pedido: De<typeof ncs.mudarPrazo>) {
  return fazer(pedido, ncs.mudarPrazo, undefined, DAS_NCS);
}

export async function concluirNaoConformidade(pedido: De<typeof ncs.concluir>) {
  return fazer(pedido, ncs.concluir, undefined, DAS_NCS);
}

export async function reabrirNaoConformidade(pedido: De<typeof ncs.reabrir>) {
  return fazer(pedido, ncs.reabrir, undefined, DAS_NCS);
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
