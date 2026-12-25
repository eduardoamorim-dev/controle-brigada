import { and, eq } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { user } from "@/modulos/identidade/schema";
import {
  contem,
  type Lugar,
  type PessoaVista,
  vejoAPessoa,
  vejoCargoEm,
} from "@/modulos/organizacoes/lugar-do-cargo";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";

// Quem alcança o quê nos treinamentos.

/** A permissão vale neste lugar. Sem lugar, só quem a tem na empresa. */
const alcanca = (ator: Ator, permissao: Permissao, lugar: Lugar) =>
  concessoesPara(ator, permissao).some((c) => contem(c, lugar));

/** Cria, edita, fecha, cancela e corrige os treinamentos deste lugar. */
export const cuidaEm = (ator: Ator, lugar: Lugar) =>
  alcanca(ator, "brigada.treinamentos", lugar);

export const leEm = (ator: Ator, lugar: Lugar) =>
  alcanca(ator, "brigada.ver", lugar) || cuidaEm(ator, lugar);

export type PessoaDaEmpresa = {
  id: string;
  usuarioId: string;
  nome: string;
  suspensa: boolean;
  /** Cadastrada, ainda não entrou pela primeira vez. */
  convidada: boolean;
  lugares: Lugar[];
  /** A própria, ou quem a pessoa já vê em Pessoas com brigada.ver. */
  vejo: boolean;
  /** A própria, ou quem tem um cargo onde a pessoa cuida dos treinamentos. */
  acompanho: boolean;
};

export async function pessoasDaEmpresa(
  tx: Transacao,
  ator: Ator,
  /** Só esta pessoa, com a mesma conta: a ficha dela não lê a empresa toda. */
  soMembroId?: string,
): Promise<Map<string, PessoaDaEmpresa>> {
  const membros = await tx
    .select({
      id: membro.id,
      usuarioId: membro.usuarioId,
      nome: membro.nome,
      daConta: user.name,
      situacao: membro.situacao,
    })
    .from(membro)
    .innerJoin(user, eq(user.id, membro.usuarioId))
    .where(
      and(
        eq(membro.organizacaoId, ator.organizacaoId),
        soMembroId ? eq(membro.id, soMembroId) : undefined,
      ),
    );
  const lugares = new Map<string, Lugar[]>();
  for (const a of await tx
    .select({
      membroId: atribuicaoCargo.membroId,
      unidadeId: atribuicaoCargo.unidadeId,
      edificacaoId: atribuicaoCargo.edificacaoId,
    })
    .from(atribuicaoCargo)
    .where(soMembroId ? eq(atribuicaoCargo.membroId, soMembroId) : undefined)) {
    const dela = lugares.get(a.membroId);
    if (dela) dela.push(a);
    else lugares.set(a.membroId, [a]);
  }
  const cuidaDeTodos = pode(ator, "brigada.treinamentos", {});
  return new Map(
    membros.map((m) => {
      const dela = lugares.get(m.id) ?? [];
      const nela = (p: Permissao) =>
        dela.some((l) => vejoCargoEm(ator, l, [p]));
      const eu = m.id === ator.membroId;
      return [
        m.id,
        {
          id: m.id,
          usuarioId: m.usuarioId,
          nome: m.nome ?? m.daConta,
          suspensa: m.situacao === "suspenso",
          convidada: m.situacao === "convidado",
          lugares: dela,
          vejo: vejoAPessoa(ator, { membroId: m.id, lugares: dela }),
          acompanho: eu || cuidaDeTodos || nela("brigada.treinamentos"),
        },
      ];
    }),
  );
}

/**
 * A pessoa, se quem pede a vê; null se não existe, é de outra empresa ou não
 * é vista, sem diferença. É a única porta para as leituras da ficha dela.
 */
export async function pessoaVista(
  tx: Transacao,
  ator: Ator,
  membroId: string,
): Promise<(PessoaDaEmpresa & PessoaVista) | null> {
  const p = (await pessoasDaEmpresa(tx, ator, membroId)).get(membroId);
  return p?.vejo ? (p as PessoaDaEmpresa & PessoaVista) : null;
}
