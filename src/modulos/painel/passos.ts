import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
import { equipamento } from "@/modulos/equipamentos/schema";
import { local } from "@/modulos/estrutura/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import { inspecao } from "@/modulos/rondas/schema";

/**
 * Os passos de começo valem pela empresa inteira, seja qual for o alcance de
 * quem olha. De propósito sem conferir permissão: a resposta é só sim ou não.
 */
export async function passosDeComeco(ator: Ator) {
  return comContexto(contextoDe(ator), async (tx) => {
    const [estrutura] = await tx
      .select({ id: local.id })
      .from(local)
      .innerJoin(edificacao, eq(edificacao.id, local.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          isNull(local.paiId),
          isNull(local.arquivadoEm),
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
        ),
      )
      .limit(1);
    const [aparelho] = await tx
      .select({ id: equipamento.id })
      .from(equipamento)
      .where(ne(equipamento.situacao, "retirado"))
      .limit(1);
    const [{ pessoas }] = await tx
      .select({ pessoas: sql<number>`count(*)::int` })
      .from(membro)
      .where(eq(membro.situacao, "ativo"));
    const [feita] = await tx
      .select({ id: inspecao.id })
      .from(inspecao)
      .limit(1);
    const feitos = {
      estrutura: Boolean(estrutura),
      equipamentos: Boolean(aparelho),
      brigada: pessoas > 1,
      ronda: Boolean(feita),
    };
    return {
      ...feitos,
      /** A partir daqui os cartões saem, e o que faltar vira uma linha. */
      emUso: feitos.equipamentos && feitos.ronda,
    };
  });
}
