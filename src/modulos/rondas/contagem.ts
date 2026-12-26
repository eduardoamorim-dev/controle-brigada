import "server-only";
import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { semLacoAninhado, type Transacao } from "@/db/cliente";
import type { Data } from "@/modulos/equipamentos/regras";
import { equipamento } from "@/modulos/equipamentos/schema";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { edificacao } from "@/modulos/organizacoes/schema";
import { noAlcance } from "./comum";
import { hojeDasRondas, mesDe } from "./regras";
import {
  inspecao,
  justificativa,
  naoConformidade,
  ronda,
  rondaItemFechado,
} from "./schema";

// Os números do menu, que aparecem em toda página: contados no banco, sem
// montar a lista de cada ronda. A regra é a de `listarRondas` e de
// `ncsAbertas`, e os testes comparam com elas. Nada aqui grava: a virada do
// mês (`porEmDia`) não é chamada, e antes dela o mês novo ainda não tem ronda.

/**
 * Das rondas deste mês que a pessoa vê, quantas estão concluídas. Null: não vê
 * rondas em lugar nenhum, ou não há ronda do mês à vista (antes da virada do
 * mês, por exemplo). A conta de cada ronda é a do cartão dela: só os
 * equipamentos dos prédios que a pessoa vê; em manutenção sem inspeção não
 * conta; resolvido é ter inspeção que vale ou a última justificativa aceita.
 * Ronda sem nenhum equipamento à vista não entra.
 */
export async function rondasDoMesNoMenu(
  tx: Transacao,
  ator: Ator,
  hoje: Data = hojeDasRondas(),
): Promise<{ concluidas: number; total: number } | null> {
  if (!pode(ator, "rondas.ver")) return null;
  const mes = mesDe(hoje);
  const vejo = noAlcance(ator, "rondas.ver");
  const resolvido = sql<boolean>`(
    exists (select 1 from ${inspecao} i
             where i.ronda_id = ${ronda.id}
               and i.equipamento_id = ${equipamento.id}
               and i.substituida_por is null)
    or (select j.situacao from ${justificativa} j
         where j.ronda_id = ${ronda.id}
           and j.equipamento_id = ${equipamento.id}
         order by j.criado_em desc limit 1) = 'aceita')`;
  const abertas = await semLacoAninhado(tx, () =>
    tx
      .select({
        id: ronda.id,
        // Em manutenção e sem resolver, fica fora da conta.
        total: sql<number>`count(*) filter (where ${equipamento.situacao} = 'em_uso' or ${resolvido})::int`,
        resolvidos: sql<number>`count(*) filter (where ${resolvido})::int`,
      })
      .from(ronda)
      .innerJoin(edificacao, eq(edificacao.unidadeId, ronda.unidadeId))
      .innerJoin(
        equipamento,
        and(
          eq(equipamento.edificacaoId, edificacao.id),
          eq(equipamento.tipo, sql`${ronda.tipo}`),
          ne(equipamento.situacao, "retirado"),
        ),
      )
      .where(
        and(
          eq(ronda.mes, mes),
          isNull(ronda.fechadaEm),
          sql`(${ronda.edificacaoIds} is null or ${ronda.edificacaoIds} ? ${equipamento.edificacaoId}::text)`,
          vejo,
        ),
      )
      .groupBy(ronda.id),
  );
  // A que já fechou neste mês tem a lista guardada.
  const fechadas = await tx
    .select({
      id: ronda.id,
      total: sql<number>`count(*)::int`,
      resolvidos: sql<number>`count(*) filter (where ${rondaItemFechado.resultado} <> 'pendente')::int`,
    })
    .from(ronda)
    .innerJoin(rondaItemFechado, eq(rondaItemFechado.rondaId, ronda.id))
    .innerJoin(edificacao, eq(edificacao.id, rondaItemFechado.edificacaoId))
    .where(
      and(eq(ronda.mes, mes), isNotNull(ronda.fechadaEm), vejoOFechado(ator)),
    )
    .groupBy(ronda.id);
  const todas = [...abertas, ...fechadas];
  // Sem ronda à vista (o mês ainda não virou, ou nenhuma tem equipamento que
  // a pessoa veja), o menu não mostra selo: "0 de 0" não diz nada.
  if (todas.length === 0) return null;
  return {
    total: todas.length,
    concluidas: todas.filter((r) => r.total > 0 && r.resolvidos >= r.total)
      .length,
  };
}

/**
 * O corte de `rondas.ver` sobre o prédio GUARDADO no item fechado (o
 * equipamento pode ter mudado de prédio depois).
 */
function vejoOFechado(ator: Ator) {
  const concessoes = concessoesPara(ator, "rondas.ver");
  if (concessoes.some((c) => !c.unidadeId)) return undefined;
  if (concessoes.length === 0) return sql`false`;
  // `or` do drizzle, que põe os parênteses: solto com " or ", o "ou" sairia
  // do "e" de quem chama, e da segunda concessão em diante o mês não valeria.
  return or(
    ...concessoes.map((c) =>
      c.edificacaoId
        ? eq(rondaItemFechado.edificacaoId, c.edificacaoId)
        : eq(edificacao.unidadeId, c.unidadeId as string),
    ),
  );
}

/**
 * Quantas não-conformidades abertas a pessoa vê: o corte de `ncsAbertas`, só
 * contando. Null: não vê não-conformidades em lugar nenhum.
 */
export async function ncsAbertasNoMenu(
  tx: Transacao,
  ator: Ator,
): Promise<number | null> {
  if (!pode(ator, "nao_conformidades.ver")) return null;
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: sql<number>`count(*)::int` })
      .from(naoConformidade)
      .innerJoin(equipamento, eq(equipamento.id, naoConformidade.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(
        and(
          ne(naoConformidade.situacao, "concluida"),
          noAlcance(ator, "nao_conformidades.ver"),
        ),
      ),
  );
  return total;
}
