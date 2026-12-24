import type { Data, Prazo, Tipo } from "@/modulos/equipamentos/regras";

// Quais coisas viram alerta, em que grupo e em que ordem. Sem banco: recebe o
// que foi lido e devolve linhas. O alerta é calculado na hora, não é gravado.

export const ASSUNTOS = [
  "prazos",
  "nao_conformidades",
  "rondas",
  "respostas",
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
);

export type Fontes = {
  prazos: PrazoEmAlerta[];
  ncs: NcAberta[];
  rondas: RondaEmAlerta[];
  justificativas: Justificativa[];
  problemas: Problema[];
};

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
    if (!falta || (!r.atrasada && r.diasParaFechar > DIAS_DO_FIM_DO_MES)) {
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

/** "3 vencidos, 2 atrasados, 5 nos próximos 30 dias." */
export function numerosDosAlertas(lista: Alerta[]) {
  const conta = (quais: (a: Alerta) => boolean) => lista.filter(quais).length;
  return {
    vencidos: conta((a) => a.linha === "prazo" && a.quando.includes("passou")),
    atrasados: conta((a) => a.linha !== "prazo" && a.quando.includes("passou")),
    proximos: conta((a) => a.quando.includes("proximos")),
  };
}
