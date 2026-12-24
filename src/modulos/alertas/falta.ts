import "server-only";
import { inArray } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Tipo } from "@/modulos/equipamentos/regras";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { alcancesDasEdificacoes } from "@/modulos/organizacoes/servico";
import { arvore } from "@/modulos/rondas/comum";
import {
  equipamentosDaRonda,
  estadosNaRonda,
  type Ronda,
} from "@/modulos/rondas/lista";
import { rondaPavimento } from "@/modulos/rondas/schema";

// O que falta em cada pavimento das rondas abertas: para "É seu", os
// pavimentos livres e o filtro de edificação das rondas.

export type PavimentoComFalta = {
  rondaId: string;
  tipo: Tipo;
  unidadeId: string;
  edificacaoId: string;
  edificacao: string;
  pavimentoId: string;
  pavimento: string;
  /** A posição na estrutura, para listar na ordem do prédio. */
  ordem: number;
  /** O que ainda dá para inspecionar, como o "próximo" da tela da ronda. */
  faltam: number;
  /** Com justificativa que o chefe ainda não respondeu. */
  esperando: number;
  /** A pessoa inspeciona, ou distribui ou planeja, neste prédio. */
  faz: boolean;
  organiza: boolean;
  /** A pessoa está entre quem faz este pavimento, e inspeciona ali. */
  meu: boolean;
  /** Ninguém é dono, e a pessoa inspeciona ali. */
  livre: boolean;
};

export async function faltaPorPavimento(
  tx: Transacao,
  ator: Ator,
  rondas: Ronda[],
): Promise<PavimentoComFalta[]> {
  if (rondas.length === 0) return [];
  const donos = new Map(
    (
      await tx
        .select()
        .from(rondaPavimento)
        .where(
          inArray(
            rondaPavimento.rondaId,
            rondas.map((r) => r.id),
          ),
        )
    ).map((p) => [`${p.rondaId}:${p.pavimentoId}`, p.membroIds]),
  );
  const posso = new Map(
    [...(await alcancesDasEdificacoes(ator, tx))].map(([id, alcance]) => [
      id,
      {
        ver: pode(ator, "rondas.ver", alcance),
        faz: pode(ator, "rondas.inspecionar", alcance),
        organiza:
          pode(ator, "rondas.distribuir", alcance) ||
          pode(ator, "rondas.planejar", alcance),
      },
    ]),
  );
  const resultado: PavimentoComFalta[] = [];
  for (const r of rondas) {
    const { estados } = await estadosNaRonda(tx, r.id);
    const estado = (id: string) => estados.get(id) ?? "pendente";
    const vistos = (await equipamentosDaRonda(tx, r)).filter(({ q }) => {
      const p = posso.get(q.edificacaoId);
      return (
        q.situacao === "em_uso" &&
        (estado(q.id) === "pendente" || estado(q.id) === "esperando") &&
        (p?.ver || p?.faz)
      );
    });
    if (vistos.length === 0) continue;
    const { locais, predios } = await arvore(
      tx,
      vistos.map(({ q }) => q.edificacaoId),
    );
    const porPavimento = new Map<string, PavimentoComFalta>();
    for (const { q } of vistos) {
      const onde = locais.get(q.localId);
      if (!onde) continue;
      let p = porPavimento.get(onde.pavimentoId);
      if (!p) {
        const ids = donos.get(`${r.id}:${onde.pavimentoId}`) ?? [];
        const faz = posso.get(q.edificacaoId)?.faz ?? false;
        p = {
          rondaId: r.id,
          tipo: r.tipo as Tipo,
          unidadeId: r.unidadeId,
          edificacaoId: q.edificacaoId,
          edificacao: predios.get(q.edificacaoId)?.nome ?? "",
          pavimentoId: onde.pavimentoId,
          pavimento: onde.pavimento,
          ordem: onde.ordem,
          faltam: 0,
          esperando: 0,
          faz,
          organiza: posso.get(q.edificacaoId)?.organiza ?? false,
          meu: faz && ids.includes(ator.membroId),
          livre: faz && ids.length === 0,
        };
        porPavimento.set(onde.pavimentoId, p);
      }
      if (estado(q.id) === "esperando") p.esperando += 1;
      else p.faltam += 1;
    }
    resultado.push(
      ...[...porPavimento.values()].sort((a, b) => a.ordem - b.ordem),
    );
  }
  return resultado;
}
