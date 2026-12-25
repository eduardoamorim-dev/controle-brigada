import "server-only";
import { sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Acao, AcaoDaPlataforma } from "./catalogo";
import { auditoria } from "./schema";

export type RegistroDeAuditoria = {
  organizacaoId: string | null;
  /** Null quando quem agiu é de fora da empresa que lê a linha. */
  atorUsuarioId: string | null;
  /** Fora do catálogo não compila: a tela precisa saber dizer o que foi. */
  acao: Acao | AcaoDaPlataforma;
  alvoTipo?: string;
  alvoId?: string;
  /** Nunca coloque senha, CPF ou token aqui. */
  dados?: Record<string, unknown>;
  ip?: string;
};

/**
 * Grava uma linha de auditoria na mesma transação da ação: ou as duas
 * acontecem, ou nenhuma.
 */
export async function registrarAuditoria(
  tx: Transacao,
  r: RegistroDeAuditoria,
): Promise<void> {
  await tx.insert(auditoria).values(r);
}

/**
 * Grava a linha só se quem agiu ainda não tem hoje (dia de Brasília) uma igual
 * para o mesmo alvo. É para o que se repete sem novidade, como abrir a mesma
 * ficha várias vezes: a primeira do dia fica, as outras não gravam nem falham.
 * Dois pedidos no mesmo instante (a mesma visita lida duas vezes, dois cliques)
 * não gravam duas: uma trava do banco, por empresa, quem agiu, alvo e ação, põe
 * o segundo para esperar o primeiro terminar, e aí ele já enxerga a linha.
 *
 * A trava vale até o fim da transação de quem chama, e por isso custa: chame
 * no FIM da transação. E ela só é pega quando ainda não há linha de hoje: a
 * primeira conferência é sem trava, e do segundo pedido do dia em diante é só
 * essa leitura. Conferir de novo depois da trava é o que fecha a corrida; tem
 * de ser outro comando, porque no mesmo ele olharia o banco de antes da espera.
 */
export async function registrarUmaVezPorDia(
  tx: Transacao,
  r: Required<
    Pick<
      RegistroDeAuditoria,
      "organizacaoId" | "atorUsuarioId" | "acao" | "alvoTipo" | "alvoId"
    >
  > &
    Pick<RegistroDeAuditoria, "ip">,
): Promise<void> {
  const jaTemHoje = sql`
    select 1 from ${auditoria} ja
     where ja.organizacao_id = ${r.organizacaoId}::uuid
       and ja.alvo_id = ${r.alvoId}
       and ja.acao = ${r.acao}
       and ja.ator_usuario_id = ${r.atorUsuarioId}
       and ja.criado_em >= date_trunc(
             'day', now() at time zone 'America/Sao_Paulo'
           ) at time zone 'America/Sao_Paulo'`;
  const { rows } = await tx.execute(sql`${jaTemHoje} limit 1`);
  if (rows.length > 0) return;
  // Só os ids e o nome da ação entram na chave; o banco guarda só o número.
  const chave = [r.organizacaoId, r.atorUsuarioId, r.alvoId, r.acao].join("|");
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`,
  );
  await tx.execute(sql`
    insert into ${auditoria}
      (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, ip)
    select ${r.organizacaoId}::uuid, ${r.atorUsuarioId}, ${r.acao},
           ${r.alvoTipo}, ${r.alvoId}, ${r.ip ?? null}
     where not exists (${jaTemHoje})`);
}
