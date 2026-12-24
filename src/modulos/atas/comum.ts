import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, concessoesPara } from "@/modulos/organizacoes/pode";
import type { MeuPapel } from "./regras";
import { ataDeliberacao, ataParticipante } from "./schema";

/** O que a pessoa é para esta ata: está na lista? responde por algo dela? */
export async function papelNaAta(
  tx: Transacao,
  ator: Ator,
  ataId: string,
): Promise<MeuPapel> {
  const { rows } = await tx.execute(sql`
    select exists (
        select 1 from ${ataParticipante}
         where ${and(
           eq(ataParticipante.ataId, ataId),
           eq(ataParticipante.membroId, ator.membroId),
         )}
      ) as participo,
      exists (
        select 1 from ${ataDeliberacao}
         where ${and(
           eq(ataDeliberacao.ataId, ataId),
           eq(ataDeliberacao.responsavelId, ator.membroId),
         )}
      ) as respondo`);
  return rows[0] as MeuPapel;
}

/**
 * "A ata `a` fica num lugar que esta permissão alcança", para o banco. É o
 * `contem` de lugar-do-cargo.ts escrito em SQL.
 */
export function alcancaNoBanco(ator: Ator, permissao: Permissao) {
  const lugares = concessoesPara(ator, permissao).map((c) =>
    !c.unidadeId
      ? sql`true`
      : c.edificacaoId
        ? sql`(a.unidade_id = ${c.unidadeId} and a.edificacao_id = ${c.edificacaoId})`
        : sql`a.unidade_id = ${c.unidadeId}`,
  );
  return lugares.length === 0
    ? sql`false`
    : sql`(${sql.join(lugares, sql` or `)})`;
}
