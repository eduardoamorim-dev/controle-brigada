import "server-only";
import { eq } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { naFila } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import {
  auditar,
  exigirEmAlgumLugar,
  exigirNaEdificacao,
  exigirNomesLivres,
  exigirSemEquipamentoEmUso,
  exigirTeto,
  gravarOrdem,
  lerId,
  novaOrdem,
  proximaOrdem,
  semEsta,
} from "./comum";
import {
  FUNDO_DEMAIS,
  ITEM_MUDOU,
  LOCAIS_POR_EDIFICACAO,
  LOCAIS_POR_EMPRESA,
  LOCAIS_POR_ENVIO,
  lerLote,
  lerNomeDoLocal,
  NOMES_POR_VEZ,
  PROFUNDIDADE_MAXIMA,
  SETORES_REPETIDOS,
  versaoDoNo,
} from "./regras";
import { local, TIPOS_DE_LOCAL } from "./schema";

// O formato dos registros de auditoria daqui é fonte de dados de
// rondas/lista.ts (a lista de um mês que fechou): não mude os campos nem apague
// por prazo sem rever lista.ts.

type Local = typeof local.$inferSelect;
type Tipo = Local["tipo"];

function lerTipo(valor: string): Tipo {
  const tipo = TIPOS_DE_LOCAL.find((t) => t === valor);
  if (!tipo) throw new RegraDeNegocio("Escolha o tipo do local.", "tipo");
  return tipo;
}

const daEdificacao = (tx: Transacao, edificacaoId: string) =>
  tx
    .select()
    .from(local)
    .where(eq(local.edificacaoId, edificacaoId))
    .orderBy(local.ordem, local.criadoEm, local.id);

const filhosDe = (lista: Local[], paiId: string | null) =>
  lista.filter((l) => l.paiId === paiId);

/** O item e os pais dele, de baixo para cima. */
function caminho(lista: Local[], id: string | null): Local[] {
  const acima: Local[] = [];
  let atual = lista.find((l) => l.id === id);
  while (atual && acima.length <= PROFUNDIDADE_MAXIMA) {
    acima.push(atual);
    const paiId = atual.paiId;
    atual = lista.find((l) => l.id === paiId);
  }
  return acima;
}

/** Quantos níveis há abaixo do item. */
function altura(lista: Local[], id: string): number {
  const filhos = filhosDe(lista, id);
  return Math.max(0, ...filhos.map((f) => 1 + altura(lista, f.id)));
}

/** A edificação e a unidade dela estão à vista. */
async function exigirAberta(tx: Transacao, edificacaoId: string) {
  const [linha] = await tx
    .select({ e: edificacao.arquivadoEm, u: unidade.arquivadoEm })
    .from(edificacao)
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(eq(edificacao.id, edificacaoId));
  if (!linha) throw new RegraDeNegocio(semEsta.edificacao);
  if (linha.u) {
    throw new RegraDeNegocio("Esta unidade está arquivada. Reative antes.");
  }
  if (linha.e) {
    throw new RegraDeNegocio("Esta edificação está arquivada. Reative antes.");
  }
}

/** O pai escolhido existe nesta edificação e não está dentro de arquivado. */
function caminhoAberto(
  lista: Local[],
  paiId: string | null,
  /** O campo do formulário em que se escolheu o pai, quando houver. */
  campo?: string,
): Local[] {
  if (!paiId) return [];
  const acima = caminho(lista, paiId);
  if (acima.length === 0) throw new RegraDeNegocio(semEsta.local, campo);
  const arquivado = acima.find((l) => l.arquivadoEm);
  if (arquivado) {
    throw new RegraDeNegocio(
      `"${arquivado.nome}" está arquivado. Reative antes.`,
      campo,
    );
  }
  return acima;
}

/** O local, com a permissão já conferida na edificação dele. */
async function achar(tx: Transacao, ator: Ator, id: string) {
  const [atual] = await tx.select().from(local).where(eq(local.id, id));
  if (!atual) throw new RegraDeNegocio(semEsta.local);
  await exigirNaEdificacao(tx, ator, atual.edificacaoId);
  const lista = await daEdificacao(tx, atual.edificacaoId);
  return { atual, lista };
}

const versao = (l: Local) =>
  versaoDoNo({
    nome: l.nome,
    tipo: l.tipo,
    dentroDe: l.paiId,
    arquivado: Boolean(l.arquivadoEm),
  });

export type Lote = { nomes: string[]; setores: string[] };

/** Os pavimentos de um envio e os setores que se repetem em cada um. */
export function lerAndares(
  nomes: string[],
  setores: string[],
  /** O campo do formulário que trouxe os nomes. */
  campo = "nomes",
): Lote {
  const lote = {
    nomes: lerLote(nomes, NOMES_POR_VEZ, campo),
    setores: lerLote(setores, SETORES_REPETIDOS, "setores"),
  };
  if (lote.nomes.length * (1 + lote.setores.length) > LOCAIS_POR_ENVIO) {
    throw new RegraDeNegocio(
      `São no máximo ${LOCAIS_POR_ENVIO} locais por envio, contando os setores.`,
      "setores",
    );
  }
  return lote;
}

/** Já na fila e com a permissão conferida. Um registro de auditoria por envio. */
export async function inserirLocais(
  tx: Transacao,
  ator: Ator,
  ip: string,
  dados: Lote & {
    edificacaoId: string;
    paiId: string | null;
    tipo: Tipo;
    primeiraOrdem: number;
  },
): Promise<string[]> {
  const { edificacaoId, paiId, tipo, nomes, setores } = dados;
  const comum = { organizacaoId: ator.organizacaoId, edificacaoId };
  const novos = nomes.length * (1 + setores.length);
  await exigirTeto(
    tx,
    local,
    {
      novos,
      maximo: LOCAIS_POR_EDIFICACAO,
      onde: eq(local.edificacaoId, edificacaoId),
    },
    "Uma edificação pode ter até 2.000 locais, contando os arquivados.",
  );
  await exigirTeto(
    tx,
    local,
    { novos, maximo: LOCAIS_POR_EMPRESA },
    "A empresa pode ter até 20.000 locais, contando os arquivados.",
  );
  const criados = await tx
    .insert(local)
    .values(
      nomes.map((nome, i) => ({
        ...comum,
        paiId,
        nome,
        tipo,
        ordem: dados.primeiraOrdem + i,
      })),
    )
    .returning({ id: local.id });
  const ids = criados.map((c) => c.id);
  if (setores.length > 0) {
    await tx.insert(local).values(
      ids.flatMap((pai) =>
        setores.map((nome, ordem) => ({
          ...comum,
          paiId: pai,
          nome,
          tipo: "setor" as const,
          ordem,
        })),
      ),
    );
  }
  await auditar(tx, ator, ip, "local.criados", "edificacao", edificacaoId, {
    paiId,
    tipo,
    quantidade: ids.length * (1 + setores.length),
    nomes,
    ...(setores.length > 0 && { setoresEmCada: setores }),
  });
  return ids;
}

export type NovosLocais = {
  edificacaoId: string;
  paiId?: string | null;
  tipo: string;
  nomes: string[];
  /** Criados dentro de cada um dos novos. */
  setores?: string[];
};

/** Um ou vários no mesmo lugar, na ordem dada. Ou entram todos, ou nenhum. */
export async function criarLocais(
  ator: Ator,
  dados: NovosLocais,
  ip: string,
): Promise<{ ids: string[]; onde: string | null }> {
  const edificacaoId = lerId(dados.edificacaoId, semEsta.edificacao);
  const paiId = dados.paiId ? lerId(dados.paiId, semEsta.local) : null;
  const tipo = lerTipo(dados.tipo);
  exigirEmAlgumLugar(ator);
  const lote = lerAndares(dados.nomes, dados.setores ?? []);
  if (lote.nomes.length === 0) {
    throw new RegraDeNegocio("Escreva pelo menos um nome.", "nomes");
  }

  return naFila(ator, async (tx, ator) => {
    await exigirNaEdificacao(tx, ator, edificacaoId);
    await exigirAberta(tx, edificacaoId);
    const lista = await daEdificacao(tx, edificacaoId);
    const acima = caminhoAberto(lista, paiId, "paiId");
    const niveis = lote.setores.length > 0 ? 2 : 1;
    if (acima.length + niveis > PROFUNDIDADE_MAXIMA) {
      throw new RegraDeNegocio(FUNDO_DEMAIS, "paiId");
    }
    const irmaos = filhosDe(lista, paiId);
    exigirNomesLivres(
      irmaos,
      lote.nomes,
      (nome) => `Já existe aqui: ${nome}. Tire da lista ou mude o nome.`,
      { campo: "nomes" },
    );
    const ids = await inserirLocais(tx, ator, ip, {
      ...lote,
      edificacaoId,
      paiId,
      tipo,
      primeiraOrdem: proximaOrdem(irmaos),
    });
    return { ids, onde: acima[0]?.nome ?? null };
  });
}

/** Nome e tipo. */
export async function editarLocal(
  ator: Ator,
  id: string,
  dados: { nome: string; tipo: string; versao: string },
  ip: string,
): Promise<void> {
  lerId(id, semEsta.local);
  const nome = lerNomeDoLocal(dados.nome);
  const tipo = lerTipo(dados.tipo);
  await naFila(ator, async (tx, ator) => {
    const { atual, lista } = await achar(tx, ator, id);
    if (dados.versao !== versao(atual)) throw new RegraDeNegocio(ITEM_MUDOU);
    await exigirAberta(tx, atual.edificacaoId);
    caminhoAberto(lista, id);
    exigirNomesLivres(
      filhosDe(lista, atual.paiId),
      [nome],
      () => `Já existe ${nome} neste lugar.`,
      { menos: id },
    );
    await tx.update(local).set({ nome, tipo }).where(eq(local.id, id));
    await auditar(tx, ator, ip, "local.editado", "local", id, {
      antes: { nome: atual.nome, tipo: atual.tipo },
      depois: { nome, tipo },
    });
  });
}

/** Muda o pai, dentro da mesma edificação. Leva junto o que está dentro. */
export async function moverLocal(
  ator: Ator,
  id: string,
  dados: { paiId: string | null; versao: string },
  ip: string,
): Promise<{ nome: string; onde: string | null }> {
  lerId(id, semEsta.local);
  const paiId = dados.paiId ? lerId(dados.paiId, semEsta.local) : null;
  return naFila(ator, async (tx, ator) => {
    const { atual, lista } = await achar(tx, ator, id);
    if (dados.versao !== versao(atual)) throw new RegraDeNegocio(ITEM_MUDOU);
    const destino = lista.find((l) => l.id === paiId)?.nome ?? null;
    const feito = { nome: atual.nome, onde: destino };
    if (atual.paiId === paiId) return feito;
    await exigirAberta(tx, atual.edificacaoId);
    caminhoAberto(lista, id);
    const acima = caminhoAberto(lista, paiId, "paiId");
    if (acima.some((l) => l.id === id)) {
      throw new RegraDeNegocio(
        "Um local não pode ficar dentro dele mesmo.",
        "paiId",
      );
    }
    if (acima.length + 1 + altura(lista, id) > PROFUNDIDADE_MAXIMA) {
      throw new RegraDeNegocio(FUNDO_DEMAIS, "paiId");
    }
    const irmaos = filhosDe(lista, paiId);
    exigirNomesLivres(
      irmaos,
      [atual.nome],
      (nome) =>
        `Já existe ${nome} ${destino ? `em ${destino}` : "direto na edificação"}. Mude o nome antes de mover.`,
      { menos: id, campo: "paiId" },
    );
    await tx
      .update(local)
      .set({ paiId, ordem: proximaOrdem(irmaos) })
      .where(eq(local.id, id));
    await auditar(tx, ator, ip, "local.movido", "local", id, {
      de: atual.paiId,
      para: paiId,
    });
    return feito;
  });
}

export async function arquivarLocal(
  ator: Ator,
  id: string,
  arquivar: boolean,
  ip: string,
): Promise<{ nome: string }> {
  lerId(id, semEsta.local);
  return naFila(ator, async (tx, ator) => {
    const { atual, lista } = await achar(tx, ator, id);
    const feito = { nome: atual.nome };
    if (Boolean(atual.arquivadoEm) === arquivar) return feito;
    // Em lugar arquivado é só leitura, para arquivar também.
    await exigirAberta(tx, atual.edificacaoId);
    if (!arquivar) {
      caminhoAberto(lista, atual.paiId);
      const pai = lista.find((l) => l.id === atual.paiId)?.nome;
      exigirNomesLivres(
        filhosDe(lista, atual.paiId),
        [atual.nome],
        (nome) =>
          `Já existe ${nome} ${pai ? `em ${pai}` : "direto na edificação"}. Mude o nome dele antes de reativar este.`,
        { menos: id, campo: null },
      );
    }
    if (arquivar) await exigirSemEquipamentoEmUso(tx, { localId: id });
    await tx
      .update(local)
      .set({ arquivadoEm: arquivar ? new Date() : null })
      .where(eq(local.id, id));
    const acao = arquivar ? "local.arquivado" : "local.reativado";
    await auditar(tx, ator, ip, acao, "local", id);
    return feito;
  });
}

export async function reordenarLocais(
  ator: Ator,
  dados: {
    edificacaoId: string;
    paiId?: string | null;
    ids: string[];
  },
  ip: string,
): Promise<void> {
  const edificacaoId = lerId(dados.edificacaoId, semEsta.edificacao);
  const paiId = dados.paiId ? lerId(dados.paiId, semEsta.local) : null;
  exigirEmAlgumLugar(ator);
  await naFila(ator, async (tx, ator) => {
    await exigirNaEdificacao(tx, ator, edificacaoId);
    await exigirAberta(tx, edificacaoId);
    const lista = await daEdificacao(tx, edificacaoId);
    caminhoAberto(lista, paiId);
    const ordens = novaOrdem(filhosDe(lista, paiId), dados.ids);
    if (ordens.length === 0) return;
    await gravarOrdem(tx, local, ordens);
    await auditar(
      tx,
      ator,
      ip,
      "local.reordenados",
      paiId ? "local" : "edificacao",
      paiId ?? edificacaoId,
      { ids: ordens.map((o) => o.id) },
    );
  });
}
