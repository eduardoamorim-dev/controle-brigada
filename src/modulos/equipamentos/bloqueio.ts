import "server-only";
import { sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { local } from "@/modulos/estrutura/schema";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao } from "@/modulos/organizacoes/schema";
import { equipamento } from "./schema";

/** A tela reconhece pelo campo, não pelo texto. */
export class HaEquipamentoEmUso extends RegraDeNegocio {
  constructor(readonly quantos: number) {
    super(
      quantos === 1
        ? "Há 1 em uso. Mova ou retire antes de arquivar."
        : `São ${quantos} em uso. Mova ou retire cada um antes de arquivar.`,
    );
  }
}

export type LugarAArquivar =
  | { unidadeId: string }
  | { edificacaoId: string }
  | { localId: string };

/**
 * Esconder um lugar com equipamento tiraria o equipamento da ronda sem ninguém
 * notar: recusa. Contam os em uso e os em manutenção, em qualquer nível.
 * Chamada já na fila da empresa, a mesma de quem cadastra e move.
 */
export async function exigirSemEquipamentoEmUso(
  tx: Transacao,
  lugar: LugarAArquivar,
) {
  const aqui =
    "unidadeId" in lugar
      ? sql`q.edificacao_id in (select id from ${edificacao} where unidade_id = ${lugar.unidadeId})`
      : "edificacaoId" in lugar
        ? sql`q.edificacao_id = ${lugar.edificacaoId}`
        : sql`q.local_id in (
            with recursive dentro as (
              select id from ${local} where id = ${lugar.localId}
              union all
              select f.id from ${local} f join dentro d on f.pai_id = d.id
            )
            select id from dentro)`;
  const { rows } = await tx.execute(sql`
    select count(*)::int as total from ${equipamento} q
     where q.situacao <> 'retirado' and ${aqui}`);
  const { total } = rows[0] as { total: number };
  if (total > 0) throw new HaEquipamentoEmUso(total);
}
