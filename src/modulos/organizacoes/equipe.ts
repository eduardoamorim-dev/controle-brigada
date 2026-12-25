import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { user } from "@/modulos/identidade/schema";
import { chaveDaFila } from "./chave-da-fila";
import { ehPermissao, type Permissao, TODAS_AS_PERMISSOES } from "./permissoes";
import { type Alcance, type Ator, exigir, podeConceder } from "./pode";
import {
  EMPRESA_OCUPADA,
  EMPRESA_SUSPENSA,
  RegraDeNegocio,
  SEM_MASTER_COM_EMAIL,
} from "./regra";
import {
  atribuicaoCargo,
  cargo,
  cargoPermissao,
  membro,
  organizacao,
} from "./schema";
import { concessoesDoMembro } from "./servico";

// O que as mudanças de cargos e de pessoas têm em comum.

/** Alcance "empresa inteira". */
export const EMPRESA = { unidadeId: null, edificacaoId: null } as const;

export function contextoDe(ator: Ator) {
  return { usuarioId: ator.usuarioId, organizacaoId: ator.organizacaoId };
}

/**
 * A fila da empresa: quem muda cargos, pessoas ou a estrutura espera aqui a vez.
 * `atual` é o ator com as permissões lidas já na fila: é com ele que se decide.
 * O de fora pode ter perdido um cargo enquanto esperava.
 */
export function naFila<T>(
  ator: Ator,
  operacao: (tx: Transacao, atual: Ator) => Promise<T>,
): Promise<T> {
  return comContexto(contextoDe(ator), async (tx) => {
    await travarEquipe(tx, ator.organizacaoId);
    // Quem perdeu o acesso enquanto esperava na fila não age mais.
    // O mesmo para a empresa: quem já tinha entrado e esperava a vez não
    // grava depois de ela ser suspensa.
    const [eu] = await tx
      .select({
        situacao: membro.situacao,
        suspensaDesde: organizacao.suspensaDesde,
      })
      .from(membro)
      .innerJoin(organizacao, eq(organizacao.id, membro.organizacaoId))
      .where(eq(membro.id, ator.membroId));
    if (eu?.suspensaDesde) {
      // Com código: quem envia do aparelho PARA a fila, e não marca a
      // inspeção como recusada.
      throw new RegraDeNegocio(EMPRESA_SUSPENSA, "empresa_suspensa");
    }
    if (eu?.situacao !== "ativo") {
      throw new RegraDeNegocio("Você não tem permissão para fazer isso.");
    }
    return operacao(tx, {
      ...ator,
      concessoes: await concessoesDoMembro(tx, ator.membroId),
    });
  });
}

/**
 * Transação de quem vai mexer em cargos ou pessoas, na empresa inteira. As
 * mudanças fazem fila: sem isso, dois masters tirando o cargo um do outro ao
 * mesmo tempo deixariam a empresa sem nenhum.
 */
export function naEquipe<T>(
  ator: Ator,
  exigida: Permissao,
  operacao: (tx: Transacao, souMaster: boolean, atual: Ator) => Promise<T>,
): Promise<T> {
  return naFila(ator, async (tx, atual) => {
    exigir(atual, exigida, {});
    return operacao(tx, await temMaster(tx, ator.membroId), atual);
  });
}

/**
 * A fila da empresa. Quem espera demais desiste com um recado, para os pedidos
 * não se acumularem segurando conexões do banco.
 */
export async function travarEquipe(tx: Transacao, organizacaoId: string) {
  // O prazo vale só para entrar na fila, não para o resto da transação.
  await tx.execute(sql`set local lock_timeout = '5s'`);
  try {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${chaveDaFila(organizacaoId)}, 0))`,
    );
  } catch (erro) {
    // 55P03: o prazo acabou.
    if ((erro as { code?: string }).code !== "55P03") throw erro;
    throw new RegraDeNegocio(EMPRESA_OCUPADA);
  }
  await tx.execute(sql`set local lock_timeout to default`);
}

/**
 * Chamar antes de o membro deixar de contar como Master (perder o cargo ou ser
 * suspenso), já com a equipe travada. Toda empresa tem pelo menos um Master
 * ativo que entra com e-mail (ADR-010): conta de CPF não recupera a senha.
 */
export async function exigirOutroMasterComEmail(
  tx: Transacao,
  membroId: string,
) {
  const [alvo] = await tx
    .select({ situacao: membro.situacao, tipoConta: user.tipoConta })
    .from(membro)
    .innerJoin(user, eq(user.id, membro.usuarioId))
    .where(eq(membro.id, membroId));
  // Quem não está ativo já não conta: tirar o cargo dele não piora nada.
  if (alvo?.situacao !== "ativo") return;
  const outros = await tx
    .select({ tipoConta: user.tipoConta })
    .from(atribuicaoCargo)
    .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId))
    .innerJoin(membro, eq(membro.id, atribuicaoCargo.membroId))
    .innerJoin(user, eq(user.id, membro.usuarioId))
    .where(
      and(
        eq(cargo.master, true),
        isNull(atribuicaoCargo.unidadeId),
        eq(membro.situacao, "ativo"),
        ne(membro.id, membroId),
      ),
    );
  // Empresa de antes da regra, só com Masters de CPF: dá para tirar um deles
  // enquanto sobrar outro.
  const sobra =
    alvo.tipoConta === "email"
      ? outros.some((o) => o.tipoConta === "email")
      : outros.length > 0;
  if (!sobra) throw new RegraDeNegocio(SEM_MASTER_COM_EMAIL);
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
 * A trava "ninguém dá o que não tem", cargo a cargo, no lugar onde ele
 * vale. Vale para dar e para tirar. O Master, só o Master (ADR-009), e só na
 * empresa inteira.
 */
export async function cargoQuePossoDar(
  tx: Transacao,
  ator: Ator,
  souMaster: boolean,
  cargoId: string,
  onde: Alcance = EMPRESA,
) {
  const [c] = await tx
    .select({ id: cargo.id, nome: cargo.nome, master: cargo.master })
    .from(cargo)
    .where(eq(cargo.id, cargoId));
  if (!c) throw new RegraDeNegocio("Este cargo não existe mais.", "cargoId");
  if (c.master && !souMaster) {
    throw new RegraDeNegocio("Só o Master dá ou tira o Master.", "cargoId");
  }
  if (c.master && onde.unidadeId) {
    throw new RegraDeNegocio("O Master vale só na empresa inteira.", "cargoId");
  }
  const permissoes = await permissoesDoCargo(tx, c);
  if (permissoes.some((p) => !podeConceder(ator, p, onde))) {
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
