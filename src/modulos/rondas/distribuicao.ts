import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { local } from "@/modulos/estrutura/schema";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao } from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import {
  arvore,
  auditar,
  exigirEmAlgumLugar,
  lerId,
  quemPode,
  RECARREGUE,
  SEM_ESTE,
} from "./comum";
import { equipamentosDaRonda, type Ronda } from "./lista";
import { hojeDasRondas, rondaAberta } from "./regras";
import { ronda, rondaPavimento } from "./schema";

const DISTRIBUIR = "rondas.distribuir" as const;
const INSPECIONAR = "rondas.inspecionar" as const;

/** A ronda aberta e um pavimento dela, onde a pessoa pode fazer isto. */
async function pavimentoDaRonda(
  tx: Transacao,
  ator: Ator,
  permissao: typeof DISTRIBUIR | typeof INSPECIONAR,
  rondaId: string,
  pavimentoId: string,
) {
  const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
  const [onde] = await tx
    .select({
      edificacaoId: local.edificacaoId,
      paiId: local.paiId,
      unidadeId: edificacao.unidadeId,
    })
    .from(local)
    .innerJoin(edificacao, eq(edificacao.id, local.edificacaoId))
    .where(eq(local.id, pavimentoId));
  const alcance =
    onde && (await alcanceDaEdificacao(ator, onde.edificacaoId, tx));
  if (
    !r ||
    !alcance ||
    onde.paiId ||
    onde.unidadeId !== r.unidadeId ||
    (r.edificacaoIds && !r.edificacaoIds.includes(onde.edificacaoId))
  ) {
    throw new RegraDeNegocio(SEM_ESTE);
  }
  exigir(ator, permissao, alcance);
  if (!rondaAberta(r, hojeDasRondas())) {
    throw new RegraDeNegocio("Esta ronda fechou.");
  }
  const [atual] = await tx
    .select()
    .from(rondaPavimento)
    .where(
      and(
        eq(rondaPavimento.rondaId, rondaId),
        eq(rondaPavimento.pavimentoId, pavimentoId),
      ),
    );
  return { edificacaoId: onde.edificacaoId, atual };
}

function gravar(
  tx: Transacao,
  ator: Ator,
  chave: { rondaId: string; pavimentoId: string; edificacaoId: string },
  valores: { definido: boolean; membroIds: string[] },
) {
  return tx
    .insert(rondaPavimento)
    .values({ organizacaoId: ator.organizacaoId, ...chave, ...valores })
    .onConflictDoUpdate({
      target: [rondaPavimento.rondaId, rondaPavimento.pavimentoId],
      set: valores,
    });
}

async function pavimentosComItens(tx: Transacao, r: Ronda) {
  const itens = (await equipamentosDaRonda(tx, r)).filter(
    ({ q }) => q.situacao === "em_uso",
  );
  const { locais } = await arvore(
    tx,
    itens.map(({ q }) => q.edificacaoId),
  );
  return new Set(itens.map(({ q }) => locais.get(q.localId)?.pavimentoId));
}

const MUITOS_PAVIMENTOS = 500;

/**
 * Salva vários pavimentos de uma vez, todos ou nenhum. `nasOutras` repete nas
 * outras rondas do mês da mesma unidade, onde o prédio também entra.
 */
export function distribuir(
  ator: Ator,
  pedido: { rondaId: unknown; pavimentos: unknown; nasOutras?: boolean },
  ip: string,
) {
  exigirEmAlgumLugar(ator, DISTRIBUIR);
  const rondaId = lerId(pedido.rondaId);
  const lista = pedido.pavimentos;
  if (
    !Array.isArray(lista) ||
    lista.length === 0 ||
    lista.length > MUITOS_PAVIMENTOS
  ) {
    throw new RegraDeNegocio(RECARREGUE);
  }
  const pedidos = new Map(
    lista.map((p) => {
      const membros = p?.membroIds;
      if (!Array.isArray(membros) || membros.length > 30) {
        throw new RegraDeNegocio("Escolha até 30 pessoas.", "membroIds");
      }
      return [
        lerId(p.pavimentoId),
        [...new Set(membros.map((m: unknown) => lerId(m)))],
      ];
    }),
  );
  return naFila(ator, async (tx, atual) => {
    const podemNo = new Map<string, Set<string>>();
    const feitos: { pavimentoId: string; edificacaoId: string }[] = [];
    for (const [pavimentoId, membroIds] of pedidos) {
      const { edificacaoId } = await pavimentoDaRonda(
        tx,
        atual,
        DISTRIBUIR,
        rondaId,
        pavimentoId,
      );
      let podem = podemNo.get(edificacaoId);
      if (!podem) {
        podem = await quemPode(tx, atual, INSPECIONAR, edificacaoId);
        podemNo.set(edificacaoId, podem);
      }
      if (membroIds.some((id) => !podem.has(id))) {
        throw new RegraDeNegocio(
          "Uma das pessoas não faz rondas aqui. Recarregue a página.",
          "membroIds",
        );
      }
      feitos.push({ pavimentoId, edificacaoId });
    }
    const alvos = [rondaId];
    const [esta] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    const outras =
      pedido.nasOutras === true
        ? await tx
            .select()
            .from(ronda)
            .where(
              and(
                eq(ronda.mes, esta.mes),
                eq(ronda.unidadeId, esta.unidadeId),
                ne(ronda.id, rondaId),
                isNull(ronda.fechadaEm),
              ),
            )
        : [];
    for (const r of [esta, ...outras]) {
      // Nas outras, só onde elas têm o que inspecionar.
      const tem = r.id === rondaId ? null : await pavimentosComItens(tx, r);
      let gravou = false;
      for (const { pavimentoId, edificacaoId } of feitos) {
        if (tem && !tem.has(pavimentoId)) continue;
        gravou = true;
        const membroIds = pedidos.get(pavimentoId) ?? [];
        await gravar(
          tx,
          atual,
          { rondaId: r.id, pavimentoId, edificacaoId },
          { definido: membroIds.length > 0, membroIds },
        );
      }
      if (r.id !== rondaId && gravou) alvos.push(r.id);
    }
    await auditar(tx, atual, ip, "ronda.distribuida", "ronda", rondaId, {
      pavimentos: Object.fromEntries(pedidos),
      rondas: alvos,
    });
    return { pavimentos: feitos.length, rondas: alvos.length };
  });
}

/** "Vou fazer este": só o pavimento livre, e o primeiro leva. */
export function pegarPavimento(
  ator: Ator,
  pedido: { rondaId: unknown; pavimentoId: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, INSPECIONAR);
  const rondaId = lerId(pedido.rondaId);
  const pavimentoId = lerId(pedido.pavimentoId);
  return naFila(ator, async (tx, atual) => {
    const { edificacaoId, atual: linha } = await pavimentoDaRonda(
      tx,
      atual,
      INSPECIONAR,
      rondaId,
      pavimentoId,
    );
    if (linha?.membroIds.includes(atual.membroId)) return;
    if (linha && linha.membroIds.length > 0) {
      // Quem perdeu o acesso não segura o pavimento.
      const podem = await quemPode(tx, atual, INSPECIONAR, edificacaoId);
      if (linha.membroIds.some((id) => podem.has(id))) {
        throw new RegraDeNegocio("Outra pessoa já ficou com este pavimento.");
      }
    }
    await gravar(
      tx,
      atual,
      { rondaId, pavimentoId, edificacaoId },
      { definido: false, membroIds: [atual.membroId] },
    );
    await auditar(tx, atual, ip, "ronda.pavimento_pego", "ronda", rondaId, {
      pavimentoId,
    });
  });
}

/** "Deixar livre": só o que a própria pessoa pegou. */
export function deixarPavimento(
  ator: Ator,
  pedido: { rondaId: unknown; pavimentoId: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, INSPECIONAR);
  const rondaId = lerId(pedido.rondaId);
  const pavimentoId = lerId(pedido.pavimentoId);
  return naFila(ator, async (tx, atual) => {
    const { edificacaoId, atual: linha } = await pavimentoDaRonda(
      tx,
      atual,
      INSPECIONAR,
      rondaId,
      pavimentoId,
    );
    if (!linha || linha.definido) return;
    if (!linha.membroIds.includes(atual.membroId)) return;
    await gravar(
      tx,
      atual,
      { rondaId, pavimentoId, edificacaoId },
      {
        definido: false,
        membroIds: linha.membroIds.filter((id) => id !== atual.membroId),
      },
    );
    await auditar(tx, atual, ip, "ronda.pavimento_livre", "ronda", rondaId, {
      pavimentoId,
    });
  });
}
