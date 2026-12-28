import type { Data, Prazo, Tipo } from "@/modulos/equipamentos/regras";
import type { TipoDeDocumento } from "@/modulos/regularizacao/regras";

// Quais coisas viram alerta, em que grupo e em que ordem. Sem banco: recebe o
// que foi lido e devolve linhas. O alerta é calculado na hora, não é gravado.

export const ASSUNTOS = [
  "prazos",
  "nao_conformidades",
  "rondas",
  "respostas",
  "treinamentos",
  "regularizacao",
] as const;
export type Assunto = (typeof ASSUNTOS)[number];

export const QUANDOS = ["passou", "proximos", "sem_data"] as const;
export type Quando = (typeof QUANDOS)[number];

/** Na ordem em que a tela mostra. */
export const GRUPOS = [
  "passou",
  "grave",
  "resposta",
  "proximos",
  "sem_data",
] as const;
export type Grupo = (typeof GRUPOS)[number];

/** O fim do mês avisa com estes dias de antecedência. PROVISÓRIO. */
export const DIAS_DO_FIM_DO_MES = 7;

export type PrazoEmAlerta = {
  equipamentoId: string;
  codigo: string;
  /** A forma do código que ordena: 9 antes de 10. */
  ordem: string;
  tipo: Tipo;
  descricao: string;
  localId: string;
  unidadeId: string;
  edificacaoId: string;
  vencido: { prazo: Prazo; venceEm: Data } | null;
  breve: { prazo: Prazo; venceEm: Data } | null;
  semData: Prazo[];
};

export type NcAberta = {
  id: string;
  numero: number;
  titulo: string;
  gravidade: "alta" | "media" | "baixa";
  prazo: Data | null;
  responsavelId: string | null;
  equipamentoId: string;
  codigo: string;
  tipo: Tipo;
  localId: string;
  unidadeId: string;
  edificacaoId: string;
};

export type RondaEmAlerta = {
  rondaId: string;
  tipo: Tipo;
  unidadeId: string;
  unidade: string;
  total: number;
  resolvidos: number;
  fazerAte: Data;
  atrasada: boolean;
  /** 0: o mês acaba hoje. */
  diasParaFechar: number;
};

export type Justificativa = {
  id: string;
  rondaId: string;
  equipamentoId: string;
  codigo: string;
  tipo: Tipo;
  localId: string;
  unidadeId: string;
  edificacaoId: string;
  edificacaoAtualId: string;
  motivo: string;
  em: Date;
  porUsuarioId: string;
};

/** Item não crítico reprovado que ninguém decidiu se vira não-conformidade. */
export type Problema = {
  inspecaoId: string;
  itemId: string;
  rondaId: string;
  equipamentoId: string;
  codigo: string;
  tipo: Tipo;
  localId: string;
  unidadeId: string;
  edificacaoId: string;
  edificacaoAtualId: string;
  problema: string;
  em: Date;
};

/** O certificado de uma pessoa num curso, vencido ou perto de vencer. */
export type TreinamentoEmAlerta = {
  membroId: string;
  /** Já passou pela regra de quem vê a pessoa. Vai à tela como `pessoa`. */
  nome: string;
  tipoId: string;
  /** O nome do tipo de treinamento. Não é `tipo`: esse é o de equipamento. */
  curso: string;
  venceEm: Data;
  vencido: boolean;
  /** A turma que deu o certificado; null se a pessoa não pode abri-la. */
  treinamentoId: string | null;
};

/** Um documento de regularização do prédio, vencido ou no prazo de aviso. */
export type DocumentoEmAlerta = {
  documentoId: string;
  /** O tipo do documento ("avcb"). Não é `tipo`: esse é o de equipamento. */
  documento: TipoDeDocumento;
  numero: string | null;
  venceEm: Data;
  vencido: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/** Um prédio sem AVCB nem CLCB em vigor, e sem dispensa. */
export type PredioSemDocumentoEmAlerta = {
  processoEmAndamento: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/** Uma exigência aberta de um processo, com o prazo passado ou chegando. */
export type ExigenciaEmAlerta = {
  exigenciaId: string;
  texto: string;
  prazo: Data;
  vencida: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/** Uma vistoria sem resultado, marcada para breve ou já passada. */
export type VistoriaEmAlerta = {
  vistoriaId: string;
  tipo: string;
  data: Data;
  atrasada: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

export type Alerta = {
  chave: string;
  assunto: Assunto;
  /** Em quais valores de "Quando" entra. */
  quando: Quando[];
  grupo: Grupo;
  /** O mais antigo primeiro, dentro do grupo. */
  data: string;
  desempate: string;
} & (
  | ({ linha: "prazo" } & PrazoEmAlerta)
  | ({ linha: "nc"; foraDoPrazo: boolean } & NcAberta)
  | ({ linha: "ronda" } & RondaEmAlerta)
  | ({ linha: "justificativa" } & Justificativa)
  | ({ linha: "problema" } & Problema)
  | ({ linha: "treinamento" } & TreinamentoEmAlerta)
  | ({ linha: "documento" } & DocumentoEmAlerta)
  | ({ linha: "sem_documento" } & PredioSemDocumentoEmAlerta)
  | ({ linha: "exigencia" } & ExigenciaEmAlerta)
  | ({ linha: "vistoria" } & VistoriaEmAlerta)
);

export type Fontes = {
  prazos: PrazoEmAlerta[];
  ncs: NcAberta[];
  rondas: RondaEmAlerta[];
  justificativas: Justificativa[];
  problemas: Problema[];
};

/**
 * A ronda aberta com item faltando só vira alerta atrasada ou no fim do mês.
 * A contagem do sino usa a mesma, para nem ler as outras.
 */
export const rondaPedeAtencao = (atrasada: boolean, diasParaFechar: number) =>
  atrasada || diasParaFechar <= DIAS_DO_FIM_DO_MES;

/** Cada coisa uma vez, já no primeiro grupo em que cabe. */
export function alertas(f: Fontes, hoje: Data): Alerta[] {
  const lista: Alerta[] = [];
  for (const p of f.prazos) {
    const quando: Quando[] = [];
    if (p.vencido) quando.push("passou");
    if (p.breve) quando.push("proximos");
    if (p.semData.length > 0) quando.push("sem_data");
    if (quando.length === 0) continue;
    lista.push({
      ...p,
      linha: "prazo",
      chave: `prazo:${p.equipamentoId}`,
      assunto: "prazos",
      quando,
      grupo: quando[0],
      data: p.vencido?.venceEm ?? p.breve?.venceEm ?? "",
      desempate: p.ordem,
    });
  }
  for (const n of f.ncs) {
    const foraDoPrazo = n.prazo !== null && n.prazo < hoje;
    if (!foraDoPrazo && n.gravidade !== "alta") continue;
    lista.push({
      ...n,
      linha: "nc",
      foraDoPrazo,
      chave: `nc:${n.id}`,
      assunto: "nao_conformidades",
      quando: foraDoPrazo ? ["passou"] : [],
      grupo: foraDoPrazo ? "passou" : "grave",
      data: n.prazo ?? "",
      desempate: String(n.numero).padStart(9, "0"),
    });
  }
  for (const r of f.rondas) {
    const falta = r.total > r.resolvidos;
    if (!falta || !rondaPedeAtencao(r.atrasada, r.diasParaFechar)) {
      continue;
    }
    lista.push({
      ...r,
      linha: "ronda",
      chave: `ronda:${r.rondaId}`,
      assunto: "rondas",
      quando: [r.atrasada ? "passou" : "proximos"],
      grupo: r.atrasada ? "passou" : "proximos",
      data: r.fazerAte,
      desempate: r.tipo,
    });
  }
  for (const j of f.justificativas) {
    lista.push({
      ...j,
      linha: "justificativa",
      chave: `justificativa:${j.id}`,
      assunto: "respostas",
      quando: [],
      grupo: "resposta",
      data: j.em.toISOString(),
      desempate: j.codigo,
    });
  }
  for (const p of f.problemas) {
    lista.push({
      ...p,
      linha: "problema",
      chave: `problema:${p.inspecaoId}:${p.itemId}`,
      assunto: "respostas",
      quando: [],
      grupo: "resposta",
      data: p.em.toISOString(),
      desempate: p.codigo,
    });
  }
  return lista;
}

/**
 * Os certificados viram alertas à parte: só a tela de Alertas os mostra. O
 * Painel tem a sua própria lista de vencimentos e contaria em dobro.
 */
export function alertasDeTreinamento(lista: TreinamentoEmAlerta[]): Alerta[] {
  return lista.map((t) => {
    const quando: Quando = t.vencido ? "passou" : "proximos";
    return {
      ...t,
      linha: "treinamento",
      chave: `treinamento:${t.membroId}:${t.tipoId}`,
      assunto: "treinamentos",
      quando: [quando],
      grupo: quando,
      data: t.venceEm,
      desempate: `${t.nome} ${t.curso}`,
    };
  });
}

/**
 * Os documentos do prédio. Quem os lê já cortou pelo prazo de aviso de cada
 * tipo: aqui só se diz se passou ou se está perto.
 */
export function alertasDeDocumento(lista: DocumentoEmAlerta[]): Alerta[] {
  return lista.map((d) => {
    const quando: Quando = d.vencido ? "passou" : "proximos";
    return {
      ...d,
      linha: "documento",
      chave: `documento:${d.documentoId}`,
      assunto: "regularizacao",
      quando: [quando],
      grupo: quando,
      data: d.venceEm,
      desempate: `${d.edificacao} ${d.documento}`,
    };
  });
}

export function alertasDeExigencia(lista: ExigenciaEmAlerta[]): Alerta[] {
  return lista.map((x) => {
    const quando: Quando = x.vencida ? "passou" : "proximos";
    return {
      ...x,
      linha: "exigencia",
      chave: `exigencia:${x.exigenciaId}`,
      assunto: "regularizacao",
      quando: [quando],
      grupo: quando,
      data: x.prazo,
      desempate: `${x.edificacao} ${x.texto}`,
    };
  });
}

export function alertasDeVistoria(lista: VistoriaEmAlerta[]): Alerta[] {
  return lista.map((x) => {
    const quando: Quando = x.atrasada ? "passou" : "proximos";
    return {
      ...x,
      linha: "vistoria",
      chave: `vistoria:${x.vistoriaId}`,
      assunto: "regularizacao",
      quando: [quando],
      grupo: quando,
      desempate: `${x.edificacao} ${x.tipo}`,
    };
  });
}

/**
 * O que falta não tem data. Conta como atraso (alguém deixou de registrar ou de
 * dispensar), e vai depois do que tem data, no fim do grupo.
 */
export function alertasDeFalta(lista: PredioSemDocumentoEmAlerta[]): Alerta[] {
  return lista.map((p) => ({
    ...p,
    linha: "sem_documento",
    chave: `sem_avcb:${p.edificacaoId}`,
    assunto: "regularizacao",
    quando: ["passou"],
    grupo: "passou",
    data: "9999-12-31",
    desempate: `${p.unidade} ${p.edificacao}`,
  }));
}

/**
 * Filtra por assunto e "Quando", e ordena. Com "Quando", vem tudo o que combina
 * em um grupo só: é assim que "5 vencem em até 30 dias" abre 5 linhas, mesmo
 * que uma também tenha outro prazo vencido.
 */
export function filtrar(
  lista: Alerta[],
  { assunto, quando }: { assunto?: Assunto; quando?: Quando },
): Alerta[] {
  const escolhidos = lista
    .filter((a) => !assunto || a.assunto === assunto)
    .filter((a) => !quando || a.quando.includes(quando))
    .map((a) => {
      if (!quando) return a;
      // A data que ordena é a do que foi pedido.
      const data =
        a.linha === "prazo"
          ? quando === "proximos"
            ? (a.breve?.venceEm ?? "")
            : quando === "sem_data"
              ? ""
              : a.data
          : a.data;
      return { ...a, grupo: quando, data };
    });
  return escolhidos.sort(
    (a, b) =>
      GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo) ||
      a.data.localeCompare(b.data) ||
      a.desempate.localeCompare(b.desempate) ||
      a.chave.localeCompare(b.chave),
  );
}

const vence = (a: Alerta) =>
  a.linha === "prazo" ||
  a.linha === "treinamento" ||
  a.linha === "documento" ||
  a.linha === "exigencia" ||
  a.linha === "vistoria";

/**
 * "3 vencidos, 2 atrasados, 5 nos próximos 30 dias, 1 justificativa esperando."
 *
 * É a regra única do que pede ação: o resumo no alto da aba Vencimentos
 * mostra estes números, e o sino mostra a soma deles (`totalDoResumo`). Só fica
 * de fora o que está apenas sem data. Cada alerta entra em um número; a exceção
 * é o equipamento com um prazo vencido e outro a vencer, que conta nos dois.
 * A lista que chega aqui já vem cortada pelo que a pessoa pode.
 */
export function numerosDosAlertas(lista: Alerta[]) {
  const conta = (quais: (a: Alerta) => boolean) => lista.filter(quais).length;
  return {
    // Certificado vence, como o prazo: "atrasado" é o que alguém deixou de fazer.
    vencidos: conta((a) => vence(a) && a.quando.includes("passou")),
    atrasados: conta((a) => !vence(a) && a.quando.includes("passou")),
    proximos: conta((a) => a.quando.includes("proximos")),
    justificativasEsperando: conta((a) => a.linha === "justificativa"),
    problemasSemDecisao: conta((a) => a.linha === "problema"),
    // A que passou do prazo já está em `atrasados`; na lista, fora dele, só
    // entra a grave (ainda no prazo, ou sem prazo).
    gravesNoPrazo: conta((a) => a.linha === "nc" && !a.foraDoPrazo),
  };
}

/** O número do sino: tudo o que o resumo conta, somado. */
export const totalDoResumo = (numeros: ReturnType<typeof numerosDosAlertas>) =>
  Object.values(numeros).reduce((a, b) => a + b, 0);
