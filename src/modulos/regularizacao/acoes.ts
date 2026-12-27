"use server";

// Toda exportação daqui é um endereço público: cada uma tira a empresa da
// sessão, e a operação confere a permissão e o prédio.

import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir, texto } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import { MUDOU, SEM_ESTE, SEM_ESTE_PREDIO } from "./comum";
import * as consulta from "./consulta";
import * as exigencias from "./exigencias";
import * as operacoes from "./operacoes";
import * as processos from "./processos";
import * as vistorias from "./vistorias";

export type EstadoDaRegularizacao = EstadoDoFormulario & {
  /**
   * Vem com o erro, para a tela não o reconhecer pela frase. "versao": mudou
   * desde que a tela leu. "indisponivel": o documento ou o prédio sumiu ou
   * saiu do alcance. Nos dois, reler resolve. "ha_anterior": nada foi gravado;
   * confirme com a pessoa e reenvie com a mesma chave, `substituiId` e
   * `substituiVersao` de `anterior`. "ja_registrado": o primeiro envio desta
   * chave valeu e este era diferente; troque a chave e deixe conferir.
   */
  recusa?: "versao" | "indisponivel" | "ha_anterior" | "ja_registrado";
  anterior?: operacoes.Anterior;
  /** Do que acabou de ser registrado, para acender na lista. */
  id?: string;
};

// A tela nova (/predios) e a de antes, enquanto as duas existirem.
const PAGINA = ["/predios", "/regularizacao"] as const;

const A_DISPENSA_SAIU =
  "A dispensa do prédio saiu: ele voltou a ser cobrado por AVCB ou CLCB.";

const RECUSAS: Record<string, EstadoDaRegularizacao["recusa"]> = {
  [MUDOU]: "versao",
  [SEM_ESTE]: "indisponivel",
  [SEM_ESTE_PREDIO]: "indisponivel",
  [processos.SEM_ESTE_PROCESSO]: "indisponivel",
  [processos.JA_ENVIADO]: "ja_registrado",
  [exigencias.SEM_ESTA_EXIGENCIA]: "indisponivel",
  [vistorias.SEM_ESTA_VISTORIA]: "indisponivel",
};

/** Os campos de texto como vieram, para a tela não perder o que foi digitado. */
const digitado = (f: FormData) =>
  Object.fromEntries(
    [...f.entries()].filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );

async function fazer(
  f: FormData,
  operacao: (ator: Ator, ip: string) => Promise<EstadoDaRegularizacao>,
) {
  const valores = digitado(f);
  const resposta = await agir<EstadoDaRegularizacao>(
    PAGINA,
    async (ator, ip) => {
      try {
        return await operacao(ator, ip);
      } catch (erro) {
        if (erro instanceof operacoes.HaAnterior) {
          return {
            erro: erro.message,
            recusa: "ha_anterior",
            anterior: erro.anterior,
            valores,
          };
        }
        if (erro instanceof operacoes.JaRegistrado) {
          return { erro: erro.message, recusa: "ja_registrado", valores };
        }
        throw erro;
      }
    },
    valores,
  );
  const recusa =
    resposta.recusa ??
    RECUSAS[resposta.erro ?? resposta.campos?.edificacaoId ?? ""];
  return recusa ? { ...resposta, recusa } : resposta;
}

const inteiro = (f: FormData, nome: string) => Number(texto(f, nome));

const camposDe = (f: FormData) => ({
  numero: texto(f, "numero"),
  orgao: texto(f, "orgao"),
  emitidoEm: texto(f, "emitidoEm"),
  venceEm: texto(f, "venceEm"),
  observacao: texto(f, "observacao"),
});

/**
 * Campos: `chave` (um uuid por formulário aberto), `edificacaoId`, `tipo`,
 * `numero`, `orgao`, `emitidoEm`, `venceEm`, `observacao` e, na renovação,
 * `substituiId` e `substituiVersao`. `processoId` quando sai de um processo.
 */
export async function registrarDocumento(
  _a: EstadoDaRegularizacao,
  f: FormData,
) {
  return fazer(f, async (ator, ip) => {
    const { id, dispensaSaiu } = await operacoes.registrarDocumento(
      ator,
      {
        ...camposDe(f),
        chave: texto(f, "chave"),
        edificacaoId: texto(f, "edificacaoId"),
        tipo: texto(f, "tipo"),
        substituiId: texto(f, "substituiId") || undefined,
        substituiVersao: inteiro(f, "substituiVersao"),
        processoId: texto(f, "processoId") || undefined,
      },
      ip,
    );
    return {
      aviso: dispensaSaiu
        ? `Documento registrado. ${A_DISPENSA_SAIU}`
        : "Documento registrado.",
      id,
    };
  });
}

/** Campos: `id`, `versao` e os de texto e data. Tipo e prédio não mudam. */
export async function editarDocumento(_a: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { mudou } = await operacoes.editarDocumento(
      ator,
      texto(f, "id"),
      { ...camposDe(f), versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: mudou ? "Documento salvo." : "Nada mudou." };
  });
}

/** Campos: `id` e `versao`. */
export async function arquivarDocumento(
  _a: EstadoDaRegularizacao,
  f: FormData,
) {
  return fazer(f, async (ator, ip) => {
    await operacoes.arquivarDocumento(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: "Documento arquivado." };
  });
}

/** Campos: `id` e `versao`. */
export async function reativarDocumento(
  _a: EstadoDaRegularizacao,
  f: FormData,
) {
  return fazer(f, async (ator, ip) => {
    const { dispensaSaiu } = await operacoes.reativarDocumento(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao") },
      ip,
    );
    return {
      aviso: dispensaSaiu
        ? `Documento reativado. ${A_DISPENSA_SAIU}`
        : "Documento reativado.",
    };
  });
}

/** A página seguinte da lista, com os mesmos filtros. */
export async function listarMaisDocumentos(
  filtros: consulta.FiltrosDeDocumentos,
) {
  const { ator } = await exigirContexto();
  const { itens, total, temMais } = await consulta.listarDocumentos(
    ator,
    typeof filtros === "object" && filtros !== null ? filtros : {},
  );
  return { itens, total, temMais };
}

/** Campo: `edificacaoId`. O prédio deixa de ser cobrado por AVCB ou CLCB. */
export async function dispensarAvcb(
  _: EstadoDaRegularizacao,
  f: FormData,
): Promise<EstadoDaRegularizacao> {
  return fazer(f, async (ator, ip) => {
    await operacoes.dispensarAvcb(ator, texto(f, "edificacaoId"), ip);
    return { aviso: "Este prédio deixou de ser cobrado por AVCB ou CLCB." };
  });
}

/** Campo: `edificacaoId`. Volta a cobrar o AVCB ou CLCB do prédio. */
export async function exigirAvcb(
  _: EstadoDaRegularizacao,
  f: FormData,
): Promise<EstadoDaRegularizacao> {
  return fazer(f, async (ator, ip) => {
    await operacoes.exigirAvcb(ator, texto(f, "edificacaoId"), ip);
    return { aviso: "Este prédio voltou a ser cobrado por AVCB ou CLCB." };
  });
}

const camposDoProcesso = (f: FormData) => ({
  protocolo: texto(f, "protocolo"),
  orgao: texto(f, "orgao"),
  protocoladoEm: texto(f, "protocoladoEm"),
});

/** Campos: `chave`, `edificacaoId`, `tipo`, `protocolo`, `orgao`, `protocoladoEm`. */
export async function abrirProcesso(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { id } = await processos.abrirProcesso(
      ator,
      {
        ...camposDoProcesso(f),
        chave: texto(f, "chave"),
        edificacaoId: texto(f, "edificacaoId"),
        tipo: texto(f, "tipo"),
      },
      ip,
    );
    return { aviso: "Processo aberto.", id };
  });
}

/** Campos: `id`, `versao`, `situacao`, `protocolo`, `orgao`, `protocoladoEm`. */
export async function atualizarProcesso(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { mudou } = await processos.atualizarProcesso(
      ator,
      texto(f, "id"),
      {
        ...camposDoProcesso(f),
        versao: inteiro(f, "versao"),
        situacao: texto(f, "situacao"),
      },
      ip,
    );
    return { aviso: mudou ? "Processo salvo." : "Nada mudou." };
  });
}

/** Campos: `id` e `versao`. */
export async function arquivarProcesso(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    await processos.arquivarProcesso(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: "Processo arquivado." };
  });
}

/** A página seguinte dos processos, com os mesmos filtros. */
export async function listarMaisProcessos(
  filtros: consulta.FiltrosDeProcessos,
) {
  const { ator } = await exigirContexto();
  return consulta.listarProcessos(
    ator,
    typeof filtros === "object" && filtros !== null ? filtros : {},
  );
}

const camposDaExigencia = (f: FormData) => ({
  texto: texto(f, "texto"),
  prazo: texto(f, "prazo"),
});

/** Campos: `chave`, `processoId`, `texto`, `prazo` (opcional). */
export async function registrarExigencia(
  _: EstadoDaRegularizacao,
  f: FormData,
) {
  return fazer(f, async (ator, ip) => {
    const { id } = await exigencias.registrarExigencia(
      ator,
      {
        ...camposDaExigencia(f),
        chave: texto(f, "chave"),
        processoId: texto(f, "processoId"),
      },
      ip,
    );
    return { aviso: "Exigência registrada.", id };
  });
}

/** Campos: `id`, `versao`, `texto`, `prazo`. */
export async function editarExigencia(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { mudou } = await exigencias.editarExigencia(
      ator,
      texto(f, "id"),
      { ...camposDaExigencia(f), versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: mudou ? "Exigência salva." : "Nada mudou." };
  });
}

/** Campos: `id`, `versao` e `cumprida` ("sim" marca, o resto reabre). */
export async function cumprirExigencia(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const cumprida = texto(f, "cumprida") === "sim";
    await exigencias.cumprirExigencia(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao"), cumprida },
      ip,
    );
    return {
      aviso: cumprida ? "Exigência cumprida." : "Exigência reaberta.",
    };
  });
}

/** Campos: `id` e `versao`. */
export async function arquivarExigencia(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    await exigencias.arquivarExigencia(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: "Exigência arquivada." };
  });
}

/** As exigências de um processo, para quando a pessoa o abre. */
export async function verExigencias(processoId: string) {
  const { ator } = await exigirContexto();
  return exigencias.listarExigencias(ator, String(processoId));
}

const camposDaVistoria = (f: FormData) => ({
  data: texto(f, "data"),
  tipo: texto(f, "tipo"),
  resultado: texto(f, "resultado"),
  observacao: texto(f, "observacao"),
});

/** Campos: `chave`, `processoId`, `data`, `tipo`, `resultado`, `observacao`. */
export async function marcarVistoria(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { id } = await vistorias.marcarVistoria(
      ator,
      {
        ...camposDaVistoria(f),
        chave: texto(f, "chave"),
        processoId: texto(f, "processoId"),
      },
      ip,
    );
    return { aviso: "Vistoria registrada.", id };
  });
}

/** Campos: `id`, `versao`, `data`, `tipo`, `resultado`, `observacao`. */
export async function editarVistoria(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { mudou } = await vistorias.editarVistoria(
      ator,
      texto(f, "id"),
      { ...camposDaVistoria(f), versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: mudou ? "Vistoria salva." : "Nada mudou." };
  });
}

/** Campos: `id` e `versao`. */
export async function arquivarVistoria(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    await vistorias.arquivarVistoria(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao") },
      ip,
    );
    return { aviso: "Vistoria arquivada." };
  });
}

/** As vistorias de um processo, para quando a pessoa o abre. */
export async function verVistorias(processoId: string) {
  const { ator } = await exigirContexto();
  return vistorias.listarVistorias(ator, String(processoId));
}

/** Campos: `id` e `versao` do documento, e `processoId`. */
export async function ligarDocumento(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { mudou } = await operacoes.ligarDocumento(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao"), processoId: texto(f, "processoId") },
      ip,
    );
    return { aviso: mudou ? "Documento ligado ao processo." : "Nada mudou." };
  });
}

/** Campos: `id` e `versao` do documento. */
export async function desligarDocumento(_: EstadoDaRegularizacao, f: FormData) {
  return fazer(f, async (ator, ip) => {
    const { mudou } = await operacoes.desligarDocumento(
      ator,
      texto(f, "id"),
      { versao: inteiro(f, "versao") },
      ip,
    );
    return {
      aviso: mudou ? "Documento desligado do processo." : "Nada mudou.",
    };
  });
}

/** Os documentos que o processo pode receber, para quando a pessoa abre a janela. */
export async function verDocumentosParaLigar(processoId: string) {
  const { ator } = await exigirContexto();
  return operacoes.documentosParaLigar(ator, String(processoId));
}
