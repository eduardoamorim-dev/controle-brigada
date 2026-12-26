// Documentos de regularização de um prédio (AVCB, CLCB, projeto, ART, laudos):
// os tipos, os tetos, as regras de cada campo e a situação. Sem servidor: a
// tela usa as mesmas listas.
import { type Data, ehData, somarDias } from "@/modulos/equipamentos/regras";

// PROVISÓRIO, até o dono confirmar: lista fechada.
export const TIPOS_DE_DOCUMENTO = {
  avcb: "AVCB",
  clcb: "CLCB",
  pscip: "PSCIP (projeto aprovado)",
  art: "ART ou RRT",
  laudo: "Laudo",
  atestado_de_brigada: "Atestado de brigada",
  outro: "Outro",
} as const;
export type TipoDeDocumento = keyof typeof TIPOS_DE_DOCUMENTO;
export const CHAVES_DOS_TIPOS = Object.keys(
  TIPOS_DE_DOCUMENTO,
) as TipoDeDocumento[];

/**
 * Destes, o prédio tem um em vigor de cada vez: registrar outro pede dizer
 * qual ele substitui. Dos demais (laudos, ARTs) convivem vários.
 */
export const UM_EM_VIGOR: readonly TipoDeDocumento[] = ["avcb", "clcb"];

/**
 * Os que dizem que o prédio está regular perante os bombeiros: com um deles em
 * vigor não falta nada, e registrar um tira a dispensa do prédio.
 */
export const DE_REGULARIDADE: readonly TipoDeDocumento[] = ["avcb", "clcb"];

// PROVISÓRIOS.
export const DOCUMENTOS_POR_EDIFICACAO = 100;
export const DOCUMENTOS_POR_EMPRESA = 5_000;
export const DOCUMENTOS_POR_PESSOA_POR_DIA = 100;
export const DOCUMENTOS_POR_PAGINA = 50;

export const MAXIMOS = { numero: 60, orgao: 120, observacao: 500 } as const;

/**
 * Com quantos dias de antecedência o vencimento vira aviso, por tipo.
 * PROVISÓRIO: 30 para todos, como os outros prazos. Renovar AVCB leva meses:
 * para avisar antes, basta mudar o número do tipo aqui; a lista, os Alertas e
 * o Painel leem deste mapa.
 */
export const DIAS_DE_AVISO: Record<TipoDeDocumento, number> = {
  avcb: 30,
  clcb: 30,
  pscip: 30,
  art: 30,
  laudo: 30,
  atestado_de_brigada: 30,
  outro: 30,
};

export const SITUACOES = [
  "vencido",
  "breve",
  "em_dia",
  "sem_vencimento",
  "substituido",
  "arquivado",
] as const;
export type SituacaoDoDocumento = (typeof SITUACOES)[number];

/** Até que dia (inclusive) o vencimento deste tipo já é aviso. */
export const avisaAte = (tipo: TipoDeDocumento, hoje: Data): Data =>
  somarDias(hoje, DIAS_DE_AVISO[tipo]);

/**
 * Vence no dia: ainda vale hoje, como os prazos de equipamento. Arquivado e
 * substituído vêm primeiro: deles não se cobra o vencimento.
 */
export function situacaoDoDocumento(
  d: {
    tipo: TipoDeDocumento;
    venceEm: Data | null;
    substituido: boolean;
    arquivado: boolean;
  },
  hoje: Data,
): SituacaoDoDocumento {
  if (d.arquivado) return "arquivado";
  if (d.substituido) return "substituido";
  if (!d.venceEm) return "sem_vencimento";
  if (d.venceEm < hoje) return "vencido";
  return d.venceEm <= avisaAte(d.tipo, hoje) ? "breve" : "em_dia";
}

export type CamposDoDocumento = {
  numero: string | null;
  orgao: string | null;
  emitidoEm: Data | null;
  venceEm: Data | null;
  observacao: string | null;
};

export type FalhaDoDocumento = {
  campo: keyof CamposDoDocumento;
  mensagem: string;
};

const INVISIVEL = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const CONTROLE = /\p{Cc}/u;

function texto<C extends string>(
  valor: unknown,
  campo: C,
  maximo: number,
): string | null | { campo: C; mensagem: string } {
  const limpo = typeof valor === "string" ? valor.trim() : "";
  if (limpo.length > maximo) {
    return { campo, mensagem: `Use no máximo ${maximo} letras.` };
  }
  // Texto simples: nada que não se vê nem que inverte a leitura. Só a
  // observação pode ter mais de uma linha.
  const semQuebras =
    campo === "observacao" || campo === "texto"
      ? limpo.replace(/\r?\n/g, " ")
      : limpo;
  if (INVISIVEL.test(limpo) || CONTROLE.test(semQuebras)) {
    return { campo, mensagem: "Há um caractere que não vale." };
  }
  return limpo || null;
}

function data<C extends string>(
  valor: unknown,
  campo: C,
): Data | null | { campo: C; mensagem: string } {
  const limpo = typeof valor === "string" ? valor.trim() : "";
  if (!limpo) return null;
  return ehData(limpo) ? limpo : { campo, mensagem: "Data inválida." };
}

const falhou = <C>(v: C): v is Extract<C, { mensagem: string }> =>
  typeof v === "object" && v !== null && "mensagem" in v;

/** Lê o que veio da tela. A primeira falha diz o campo. */
export function lerCampos(
  dados: Partial<Record<keyof CamposDoDocumento, unknown>>,
  hoje: Data,
): CamposDoDocumento | FalhaDoDocumento {
  const numero = texto(dados.numero, "numero", MAXIMOS.numero);
  if (falhou(numero)) return numero;
  const orgao = texto(dados.orgao, "orgao", MAXIMOS.orgao);
  if (falhou(orgao)) return orgao;
  const emitidoEm = data(dados.emitidoEm, "emitidoEm");
  if (falhou(emitidoEm)) return emitidoEm;
  const venceEm = data(dados.venceEm, "venceEm");
  if (falhou(venceEm)) return venceEm;
  const observacao = texto(dados.observacao, "observacao", MAXIMOS.observacao);
  if (falhou(observacao)) return observacao;
  if (emitidoEm && emitidoEm > hoje) {
    return { campo: "emitidoEm", mensagem: "Esta data ainda não chegou." };
  }
  // O vencimento pode já ter passado: registra-se também o que venceu.
  if (emitidoEm && venceEm && venceEm <= emitidoEm) {
    return {
      campo: "venceEm",
      mensagem: "O vencimento precisa ser depois da emissão.",
    };
  }
  return { numero, orgao, emitidoEm, venceEm, observacao };
}

/** "AVCB nº 1234/2026", ou só "AVCB". */
export const nomeDoDocumento = (d: {
  tipo: TipoDeDocumento;
  numero: string | null;
}) =>
  d.numero
    ? `${TIPOS_DE_DOCUMENTO[d.tipo]} nº ${d.numero}`
    : TIPOS_DE_DOCUMENTO[d.tipo];

// O processo junto aos bombeiros.

export const TIPOS_DE_PROCESSO = {
  pscip: "PSCIP (projeto)",
  avcb: "AVCB",
  clcb: "CLCB",
} as const;
export type TipoDeProcesso = keyof typeof TIPOS_DE_PROCESSO;
export const CHAVES_DOS_PROCESSOS = Object.keys(
  TIPOS_DE_PROCESSO,
) as TipoDeProcesso[];

// "Com exigência" e "aguardando vistoria" não são situação: sairão das
// exigências e das vistorias, para não ficarem desencontrados.
export const SITUACOES_DO_PROCESSO = {
  em_elaboracao: "Em elaboração",
  em_analise: "Em análise",
  concluido: "Concluído",
  encerrado: "Encerrado",
} as const;
export type SituacaoDoProcesso = keyof typeof SITUACOES_DO_PROCESSO;
export const SITUACOES_ABERTAS: readonly SituacaoDoProcesso[] = [
  "em_elaboracao",
  "em_analise",
];

export const MAXIMOS_DO_PROCESSO = { protocolo: 60, orgao: 120 } as const;

// PROVISÓRIOS.
export const PROCESSOS_POR_EDIFICACAO = 50;
export const PROCESSOS_POR_EMPRESA = 2_000;
export const PROCESSOS_POR_PESSOA_POR_DIA = 200;
export const PROCESSOS_POR_PAGINA = 50;

export type CamposDoProcesso = {
  protocolo: string | null;
  orgao: string | null;
  protocoladoEm: Data | null;
};

/** Lê o que veio da tela. A primeira falha diz o campo. */
export function lerCamposDoProcesso(
  dados: Partial<Record<keyof CamposDoProcesso, unknown>>,
  hoje: Data,
): CamposDoProcesso | { campo: keyof CamposDoProcesso; mensagem: string } {
  const protocolo = texto(
    dados.protocolo,
    "protocolo",
    MAXIMOS_DO_PROCESSO.protocolo,
  );
  if (falhou(protocolo)) return protocolo;
  const orgao = texto(dados.orgao, "orgao", MAXIMOS_DO_PROCESSO.orgao);
  if (falhou(orgao)) return orgao;
  const protocoladoEm = data(dados.protocoladoEm, "protocoladoEm");
  if (falhou(protocoladoEm)) return protocoladoEm;
  if (protocoladoEm && protocoladoEm > hoje) {
    return { campo: "protocoladoEm", mensagem: "Esta data ainda não chegou." };
  }
  return { protocolo, orgao, protocoladoEm };
}

// As exigências de um processo.

export const MAXIMO_DA_EXIGENCIA = 500;

/** Com quantos dias de antecedência o prazo de uma exigência vira aviso. */
export const DIAS_DE_AVISO_DA_EXIGENCIA = 15;

// PROVISÓRIOS.
export const EXIGENCIAS_POR_PROCESSO = 100;
export const EXIGENCIAS_POR_EMPRESA = 10_000;
export const EXIGENCIAS_POR_PESSOA_POR_DIA = 200;

export type CamposDaExigencia = { texto: string; prazo: Data | null };

/** Lê o que veio da tela. A primeira falha diz o campo. */
export function lerCamposDaExigencia(
  dados: Partial<Record<keyof CamposDaExigencia, unknown>>,
): CamposDaExigencia | { campo: keyof CamposDaExigencia; mensagem: string } {
  const lido = texto(dados.texto, "texto", MAXIMO_DA_EXIGENCIA);
  if (falhou(lido)) return lido;
  if (!lido) {
    return { campo: "texto", mensagem: "Escreva o que foi exigido." };
  }
  // O prazo pode já ter passado: registra-se também o que está atrasado.
  const prazo = data(dados.prazo, "prazo");
  if (falhou(prazo)) return prazo;
  return { texto: lido, prazo };
}

// As vistorias de um processo.

export const TIPOS_DE_VISTORIA = ["interna", "bombeiros", "retorno"] as const;
export type TipoDeVistoria = (typeof TIPOS_DE_VISTORIA)[number];

export const CHAVES_DAS_VISTORIAS: Record<TipoDeVistoria, string> = {
  interna: "Interna",
  bombeiros: "Dos bombeiros",
  retorno: "Retorno",
};

export const RESULTADOS_DA_VISTORIA = [
  "aprovada",
  "com_exigencia",
  "reprovada",
  "nao_realizada",
] as const;
export type ResultadoDaVistoria = (typeof RESULTADOS_DA_VISTORIA)[number];

export const CHAVES_DOS_RESULTADOS: Record<ResultadoDaVistoria, string> = {
  aprovada: "Aprovada",
  com_exigencia: "Com exigência",
  reprovada: "Reprovada",
  nao_realizada: "Não realizada",
};

/** Com quantos dias de antecedência uma vistoria marcada vira aviso. */
export const DIAS_DE_AVISO_DA_VISTORIA = 15;

export const MAXIMO_DA_OBSERVACAO_DA_VISTORIA = 500;

// PROVISÓRIOS.
export const VISTORIAS_POR_PROCESSO = 50;
export const VISTORIAS_POR_EMPRESA = 5000;
export const VISTORIAS_POR_PESSOA_POR_DIA = 200;

export type CamposDaVistoria = {
  data: Data;
  tipo: TipoDeVistoria;
  resultado: ResultadoDaVistoria | null;
  observacao: string | null;
};

/** Lê o que veio da tela. A primeira falha diz o campo. */
export function lerCamposDaVistoria(
  dados: Partial<Record<keyof CamposDaVistoria, unknown>>,
  hoje: Data,
): CamposDaVistoria | { campo: keyof CamposDaVistoria; mensagem: string } {
  const quando = data(dados.data, "data");
  if (falhou(quando)) return quando;
  if (!quando) return { campo: "data", mensagem: "Informe a data." };
  const tipo = TIPOS_DE_VISTORIA.find((t) => t === dados.tipo);
  if (!tipo) return { campo: "tipo", mensagem: "Escolha o tipo." };
  const veio = dados.resultado ?? "";
  const resultado =
    veio === "" ? null : RESULTADOS_DA_VISTORIA.find((r) => r === veio);
  if (resultado === undefined) {
    return { campo: "resultado", mensagem: "Escolha o resultado." };
  }
  // Resultado de vistoria que ainda não chegou esconderia o aviso dela.
  if (resultado && quando > hoje) {
    return {
      campo: "resultado",
      mensagem: "A data ainda não chegou: deixe o resultado em branco.",
    };
  }
  const observacao = texto(
    dados.observacao,
    "observacao",
    MAXIMO_DA_OBSERVACAO_DA_VISTORIA,
  );
  if (falhou(observacao)) return observacao;
  return { data: quando, tipo, resultado, observacao: observacao || null };
}
