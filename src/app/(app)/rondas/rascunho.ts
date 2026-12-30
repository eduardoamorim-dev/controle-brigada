// A inspeção pela metade mora só neste aparelho (docs/design/rondas.md, 8.5):
// some ao salvar, ao sair da conta ou depois de 7 dias.

import type { Item } from "@/modulos/rondas/checklists";
import type { Resposta } from "@/modulos/rondas/regras";

const PREFIXO = "brigada:rascunho:";
export const DIAS_DO_RASCUNHO = 7;

export type ItemDaTela = Item & {
  /** Só em pergunta de prazo: a data do cadastro, ou null se falta. */
  venceEm?: string | null;
};

export type Dada = {
  resposta: Resposta;
  porque?: string;
  observacao?: string;
  abrirNc?: boolean;
};

export type FotoGuardada = {
  id: string;
  itemId: string;
  daGaleria: boolean;
};

export type Rascunho = {
  /** Para a ronda dizer qual ficou pela metade, mesmo fora do filtro. */
  codigo?: string;
  /** Criado uma vez: reenviar a mesma inspeção não duplica. */
  inspecaoId: string;
  comecouEm: string;
  checklistVersao: number;
  /** A do equipamento, como estava ao começar. */
  equipamentoVersao?: number;
  /** As perguntas do começo: valem mesmo que o checklist mude no meio. */
  itens: ItemDaTela[];
  respostas: Record<string, Dada>;
  fotos: FotoGuardada[];
  observacao: string;
  /** O código do QR, quando a inspeção foi aberta pela etiqueta. */
  codigoLido?: string;
  motivoDeRefazer?: string;
  salvoEm: number;
};

type Chave = { usuarioId: string; rondaId: string; equipamentoId: string };

export const chaveDoRascunho = (c: Chave) =>
  `${PREFIXO}${c.usuarioId}:${c.rondaId}:${c.equipamentoId}`;

export const vencido = (r: { salvoEm: number }, agora: number) =>
  agora - r.salvoEm > DIAS_DO_RASCUNHO * 24 * 60 * 60 * 1000;

/** O primeiro item sem resposta completa; o total quando não falta nenhum. */
export function primeiroPendente(r: Rascunho): number {
  const i = r.itens.findIndex((item) => !completa(r, item));
  return i < 0 ? r.itens.length : i;
}

/** Não conforme pede foto; item crítico que não se aplica pede o porquê. */
export function completa(r: Rascunho, item: ItemDaTela): boolean {
  const dada = r.respostas[item.id];
  if (!dada) return false;
  if (dada.resposta === "nao_conforme") {
    return r.fotos.some((f) => f.itemId === item.id);
  }
  if (dada.resposta === "nao_se_aplica" && item.critico) {
    return Boolean(dada.porque && dada.porque.trim().length >= 3);
  }
  return true;
}

// O localStorage pode estar cheio ou bloqueado: a inspeção segue sem rascunho.

export function lerRascunho(chave: string): Rascunho | null {
  try {
    const texto = localStorage.getItem(chave);
    if (!texto) return null;
    const lido = JSON.parse(texto) as Rascunho;
    if (!Array.isArray(lido.itens) || vencido(lido, Date.now())) {
      localStorage.removeItem(chave);
      return null;
    }
    return lido;
  } catch {
    return null;
  }
}

export function guardarRascunho(chave: string, r: Rascunho) {
  try {
    localStorage.setItem(chave, JSON.stringify(r));
  } catch {}
}

export function apagarRascunho(chave: string) {
  try {
    localStorage.removeItem(chave);
  } catch {}
}

const chaves = (prefixo: string) =>
  Array.from({ length: localStorage.length }, (_, i) =>
    localStorage.key(i),
  ).filter((k): k is string => Boolean(k?.startsWith(prefixo)));

export type Metade = {
  codigo: string;
  item: number;
  de: number;
  refazer: boolean;
};

/** O mais recente do mesmo equipamento em outra ronda. */
export function rascunhoDeOutraRonda(
  usuarioId: string,
  equipamentoId: string,
  fora: string,
) {
  let achado: { chave: string; rascunho: Rascunho } | undefined;
  try {
    for (const chave of chaves(`${PREFIXO}${usuarioId}:`)) {
      if (chave === fora || !chave.endsWith(`:${equipamentoId}`)) continue;
      const rascunho = lerRascunho(chave);
      if (!rascunho) continue;
      if (!achado || rascunho.salvoEm > achado.rascunho.salvoEm) {
        achado = { chave, rascunho };
      }
    }
  } catch {}
  return achado;
}

/** Ao abrir o app: os de qualquer pessoa e ronda que passaram do prazo. */
export function apagarRascunhosVencidos() {
  try {
    // Ler já apaga o vencido.
    for (const chave of chaves(PREFIXO)) lerRascunho(chave);
  } catch {}
}

/** Os equipamentos pela metade nesta ronda, e em que item pararam. */
export function pelaMetade(usuarioId: string, rondaId: string) {
  const prefixo = `${PREFIXO}${usuarioId}:${rondaId}:`;
  const achados = new Map<string, Metade>();
  try {
    for (const chave of chaves(prefixo)) {
      const r = lerRascunho(chave);
      if (!r) continue;
      achados.set(chave.slice(prefixo.length), {
        codigo: r.codigo ?? "",
        item: Math.min(primeiroPendente(r) + 1, r.itens.length),
        de: r.itens.length,
        refazer: Boolean(r.motivoDeRefazer),
      });
    }
  } catch {}
  return achados;
}

// QUEM OLHA OS RASCUNHOS SUMIREM. A página da ronda diz "ficou pela metade,
// suas respostas estão neste aparelho" pelo que leu ao abrir. Quando a conta
// sai (nesta aba ou em outra) os rascunhos somem, e a frase viraria mentira.
// Outra aba mexendo no aparelho chega pelo evento `storage` do navegador;
// o que esta mesma aba apaga é dito aqui, porque o evento não volta para ela.
const olhando = new Set<() => void>();
const dizerQueMudou = () => {
  for (const ouvinte of [...olhando]) ouvinte();
};

/** Chama `ouvinte` quando rascunhos somem do aparelho. Devolve como parar. */
export function aoSumiremRascunhos(ouvinte: () => void) {
  olhando.add(ouvinte);
  const deOutraAba = (e: StorageEvent) => {
    // `key` vazio é o aparelho inteiro limpo de uma vez.
    if (e.key === null || (e.key.startsWith(PREFIXO) && e.newValue === null)) {
      ouvinte();
    }
  };
  window.addEventListener("storage", deOutraAba);
  return () => {
    olhando.delete(ouvinte);
    window.removeEventListener("storage", deOutraAba);
  };
}

/** De quem são os rascunhos que há no aparelho (os ids, sem repetir). */
export function donosDosRascunhos() {
  try {
    return [
      ...new Set(
        chaves(PREFIXO).map((c) => c.slice(PREFIXO.length).split(":")[0]),
      ),
    ];
  } catch {
    return [];
  }
}

/** Quantos rascunhos desta pessoa há no aparelho. */
export function contarRascunhosDe(usuarioId: string) {
  try {
    return chaves(`${PREFIXO}${usuarioId}:`).length;
  } catch {
    return 0;
  }
}

/**
 * Os rascunhos de UMA pessoa. É o que apaga a aba que ouviu a saída de outra
 * aba: ela sabe de quem é, e não pode levar junto os de quem entrou depois.
 */
export function apagarRascunhosDe(usuarioId: string) {
  try {
    for (const chave of chaves(`${PREFIXO}${usuarioId}:`)) {
      localStorage.removeItem(chave);
    }
  } catch {}
  dizerQueMudou();
}

/** Ao sair da conta, nada do que foi respondido fica no aparelho. */
export function apagarTodosOsRascunhos() {
  try {
    for (const chave of chaves(PREFIXO)) localStorage.removeItem(chave);
  } catch {}
  dizerQueMudou();
}
