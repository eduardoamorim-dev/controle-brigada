import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehPermissao, type Permissao, TODAS_AS_PERMISSOES } from "./permissoes";
import { type Ator, exigir, podeConceder } from "./pode";
import { RegraDeNegocio } from "./regra";
import { atribuicaoCargo, cargo, cargoPermissao, membro } from "./schema";
import { concessoesDoMembro } from "./servico";

// O que as mudanças de cargos e de pessoas têm em comum.

/** Alcance "empresa inteira". */
export const EMPRESA = { unidadeId: null, edificacaoId: null } as const;

export function contextoDe(ator: Ator) {
  return { usuarioId: ator.usuarioId, organizacaoId: ator.organizacaoId };
}

/**
 * Transação de quem vai mexer em cargos ou pessoas. As mudanças de uma empresa
 * fazem fila: sem isso, dois masters tirando o cargo um do outro ao mesmo
 * tempo deixariam a empresa sem nenhum.
 */
export function naEquipe<T>(
  ator: Ator,
  exigida: Permissao,
  // `atual` é o ator com as permissões lidas já na fila: é com ele que se
  // decide. O de fora pode ter perdido um cargo enquanto esperava.
  operacao: (tx: Transacao, souMaster: boolean, atual: Ator) => Promise<T>,
): Promise<T> {
  return comContexto(contextoDe(ator), async (tx) => {
    await travarEquipe(tx, ator.organizacaoId);
    // Quem perdeu o acesso enquanto esperava na fila não age mais.
    const [eu] = await tx
      .select({ situacao: membro.situacao })
      .from(membro)
      .where(eq(membro.id, ator.membroId));
    if (eu?.situacao !== "ativo") {
      throw new RegraDeNegocio("Você não tem permissão para fazer isso.");
    }
    const atual = {
      ...ator,
      concessoes: await concessoesDoMembro(tx, ator.membroId),
    };
    exigir(atual, exigida, {});
    return operacao(tx, await temMaster(tx, ator.membroId), atual);
  });
}

export async function travarEquipe(tx: Transacao, organizacaoId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`equipe:${organizacaoId}`}, 0))`,
  );
}

/** A pessoa tem o cargo Master na empresa inteira? */
export async function temMaster(tx: Transacao, membroId: string) {
  const [linha] = await tx
    .select({ id: atribuicaoCargo.id })
    .from(atribuicaoCargo)
    .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId))
    .where(
      and(
        eq(atribuicaoCargo.membroId, membroId),
        isNull(atribuicaoCargo.unidadeId),
        eq(cargo.master, true),
      ),
    )
    .limit(1);
  return Boolean(linha);
}

export async function permissoesDoCargo(
  tx: Transacao,
  c: { id: string; master: boolean },
) {
  if (c.master) return TODAS_AS_PERMISSOES;
  const linhas = await tx
    .select({ permissao: cargoPermissao.permissao })
    .from(cargoPermissao)
    .where(eq(cargoPermissao.cargoId, c.id));
  return linhas.map((l) => l.permissao).filter(ehPermissao);
}

/**
 * A trava "ninguém dá o que não tem", cargo a cargo, na empresa inteira. Vale
 * para dar e para tirar. O Master, só o Master (ADR-009).
 */
export async function cargoQuePossoDar(
  tx: Transacao,
  ator: Ator,
  souMaster: boolean,
  cargoId: string,
) {
  const [c] = await tx
    .select({ id: cargo.id, nome: cargo.nome, master: cargo.master })
    .from(cargo)
    .where(eq(cargo.id, cargoId));
  if (!c) throw new RegraDeNegocio("Este cargo não existe mais.", "cargoId");
  if (c.master && !souMaster) {
    throw new RegraDeNegocio("Só o Master dá ou tira o Master.", "cargoId");
  }
  const permissoes = await permissoesDoCargo(tx, c);
  if (permissoes.some((p) => !podeConceder(ator, p, EMPRESA))) {
    throw new RegraDeNegocio(
      "Este cargo tem permissões que você não tem.",
      "cargoId",
    );
  }
  return c;
}

/**
 * Os vínculos de uma pessoa em todas as empresas. O banco só os mostra sem
 * empresa escolhida, então o contexto sai dela e volta no fim.
 */
export async function vinculosDe(
  tx: Transacao,
  usuarioId: string,
  voltarPara: { usuarioId: string; organizacaoId?: string },
) {
  const vinculos = await comContexto(
    { usuarioId },
    (interna) =>
      interna
        .select({
          id: membro.id,
          organizacaoId: membro.organizacaoId,
          situacao: membro.situacao,
          situacaoAnterior: membro.situacaoAnterior,
        })
        .from(membro)
        .where(eq(membro.usuarioId, usuarioId)),
    tx,
  );
  await comContexto(voltarPara, async () => {}, tx);
  return vinculos;
}
