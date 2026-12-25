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

function texto(
  valor: unknown,
  campo: "numero" | "orgao" | "observacao",
): string | null | FalhaDoDocumento {
  const limpo = typeof valor === "string" ? valor.trim() : "";
  if (limpo.length > MAXIMOS[campo]) {
    return { campo, mensagem: `Use no máximo ${MAXIMOS[campo]} letras.` };
  }
  // Texto simples: nada que não se vê nem que inverte a leitura. Só a
  // observação pode ter mais de uma linha.
  const semQuebras =
    campo === "observacao" ? limpo.replace(/\r?\n/g, " ") : limpo;
  if (INVISIVEL.test(limpo) || CONTROLE.test(semQuebras)) {
    return { campo, mensagem: "Há um caractere que não vale." };
  }
  return limpo || null;
}

function data(
  valor: unknown,
  campo: "emitidoEm" | "venceEm",
): Data | null | FalhaDoDocumento {
  const limpo = typeof valor === "string" ? valor.trim() : "";
  if (!limpo) return null;
  return ehData(limpo) ? limpo : { campo, mensagem: "Data inválida." };
}

const falhou = (v: unknown): v is FalhaDoDocumento =>
  typeof v === "object" && v !== null && "mensagem" in v;

/** Lê o que veio da tela. A primeira falha diz o campo. */
export function lerCampos(
  dados: Partial<Record<keyof CamposDoDocumento, unknown>>,
  hoje: Data,
): CamposDoDocumento | FalhaDoDocumento {
  const numero = texto(dados.numero, "numero");
  if (falhou(numero)) return numero;
  const orgao = texto(dados.orgao, "orgao");
  if (falhou(orgao)) return orgao;
  const emitidoEm = data(dados.emitidoEm, "emitidoEm");
  if (falhou(emitidoEm)) return emitidoEm;
  const venceEm = data(dados.venceEm, "venceEm");
  if (falhou(venceEm)) return venceEm;
  const observacao = texto(dados.observacao, "observacao");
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
