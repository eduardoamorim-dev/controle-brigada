import "server-only";
import { type SQL, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { user } from "@/modulos/identidade/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Lugar, PessoaVista } from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, concessoesPara } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  cargo,
  edificacao,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  LINHAS_DA_ARVORE,
  lerBusca,
  PESSOAS_POR_PAGINA,
  padraoDaBusca,
  vejoABrigadaEm,
  veOutrasPessoas,
} from "./regras";

// Só leitura. O corte pelo alcance é feito no banco, em toda consulta: o que
// a pessoa não vê não é lido, não é contado e não entra na busca.

/**
 * "Vejo esta atribuição", para o banco, com a atribuição no apelido `ac`. É o
 * `vejoABrigadaEm` de regras.ts escrito em SQL, mais os meus próprios cargos.
 */
function vejoNoBanco(ator: Ator): SQL {
  const partes = concessoesPara(ator, "brigada.ver").map((c) =>
    !c.unidadeId
      ? sql`true`
      : c.edificacaoId
        ? sql`(ac.unidade_id is null or (ac.unidade_id = ${c.unidadeId}
            and (ac.edificacao_id is null or ac.edificacao_id = ${c.edificacaoId})))`
        : sql`(ac.unidade_id is null or ac.unidade_id = ${c.unidadeId})`,
  );
  return sql`(${sql.join([sql`ac.membro_id = ${ator.membroId}`, ...partes], sql` or `)})`;
}

/** A atribuição `ac` foi dada exatamente neste lugar. */
const noLugar = ({ unidadeId, edificacaoId }: Lugar) =>
  sql`ac.unidade_id is not distinct from ${unidadeId}::uuid
    and ac.edificacao_id is not distinct from ${edificacaoId}::uuid`;

const chaveDe = ({ unidadeId, edificacaoId }: Lugar) =>
  `${unidadeId ?? ""}/${edificacaoId ?? ""}`;

export type CargoNoLugar = { id: string; nome: string; pessoas: number };

export type NoDaBrigada = Lugar & {
  tipo: "empresa" | "unidade" | "edificacao";
  /** 0 na empresa, 1 na unidade, 2 no prédio: o recuo na tela. */
  nivel: 0 | 1 | 2;
  /** Nulo na empresa inteira. */
  nome: string | null;
  /**
   * Só no prédio: a unidade dele. O nó da unidade pode não vir (ninguém tem
   * cargo dado na unidade toda), e o prédio ainda precisa dizer de onde é.
   */
  unidadeNome: string | null;
  arquivado: boolean;
  /** Pessoas com cargo dado aqui, das que quem pede vê. */
  pessoas: number;
  /** Os cargos dados aqui, com quantas pessoas cada um, pelo nome. */
  cargos: CargoNoLugar[];
  /**
   * Só quando a árvore veio cortada: a lista de cargos deste lugar parou no
   * meio, ou nem foi lida. `pessoas` continua certo.
   */
  cargosIncompletos: boolean;
};

/**
 * A árvore: a empresa inteira, as unidades e os prédios em que há cargo dado
 * que a pessoa vê. Sem nomes de gente: esses vêm, por página, de
 * `pessoasDoLugar`.
 */
export async function brigadaPorLugar(ator: Ator) {
  return comContexto(contextoDe(ator), async (tx) => {
    const vejo = vejoNoBanco(ator);
    const { rows: porCargo } = await tx.execute(sql`
      select ac.unidade_id as "unidadeId", ac.edificacao_id as "edificacaoId",
             c.id, c.nome, count(distinct ac.membro_id)::int as pessoas
        from ${atribuicaoCargo} ac
        join ${cargo} c on c.id = ac.cargo_id
       where ${vejo}
       group by ac.unidade_id, ac.edificacao_id, c.id, c.nome
       order by ac.unidade_id nulls first, ac.edificacao_id nulls first,
                c.nome, c.id
       limit ${LINHAS_DA_ARVORE + 1}`);
    // Quem tem dois cargos no mesmo lugar conta uma vez no lugar.
    const { rows: porLugar } = await tx.execute(sql`
      select ac.unidade_id as "unidadeId", ac.edificacao_id as "edificacaoId",
             count(distinct ac.membro_id)::int as pessoas
        from ${atribuicaoCargo} ac
       where ${vejo}
       group by ac.unidade_id, ac.edificacao_id
       order by ac.unidade_id nulls first, ac.edificacao_id nulls first
       limit ${LINHAS_DA_ARVORE + 1}`);
    const linhas = porCargo as (Lugar & CargoNoLugar)[];
    const lugares = porLugar as (Lugar & { pessoas: number })[];
    const cortado =
      linhas.length > LINHAS_DA_ARVORE || lugares.length > LINHAS_DA_ARVORE;

    // Só os nomes dos lugares que aparecem.
    const unidadeIds = [
      ...new Set(lugares.flatMap((l) => (l.unidadeId ? [l.unidadeId] : []))),
    ];
    const edificacaoIds = [
      ...new Set(
        lugares.flatMap((l) => (l.edificacaoId ? [l.edificacaoId] : [])),
      ),
    ];
    const unidades = new Map(
      (unidadeIds.length
        ? ((
            await tx.execute(sql`
              select id, nome, arquivado_em is not null as arquivado
                from ${unidade} where id = any(${sql`array[${sql.join(
                  unidadeIds.map((id) => sql`${id}::uuid`),
                  sql`, `,
                )}]`})`)
          ).rows as { id: string; nome: string; arquivado: boolean }[])
        : []
      ).map((u) => [u.id, u]),
    );
    const predios = new Map(
      (edificacaoIds.length
        ? ((
            await tx.execute(sql`
              select id, nome, arquivado_em is not null as arquivado
                from ${edificacao} where id = any(${sql`array[${sql.join(
                  edificacaoIds.map((id) => sql`${id}::uuid`),
                  sql`, `,
                )}]`})`)
          ).rows as { id: string; nome: string; arquivado: boolean }[])
        : []
      ).map((p) => [p.id, p]),
    );

    // As duas leituras andam na mesma ordem de lugar. Cortada a de cargos, o
    // lugar da primeira linha que ficou de fora e os seguintes têm a lista
    // incompleta; os de antes vieram inteiros.
    const parouEm =
      linhas.length > LINHAS_DA_ARVORE
        ? chaveDe(linhas[LINHAS_DA_ARVORE])
        : null;
    const cargosDe = new Map<string, CargoNoLugar[]>();
    for (const { unidadeId, edificacaoId, ...c } of linhas.slice(
      0,
      LINHAS_DA_ARVORE,
    )) {
      const chave = chaveDe({ unidadeId, edificacaoId });
      const lista = cargosDe.get(chave);
      if (lista) lista.push(c);
      else cargosDe.set(chave, [c]);
    }
    const nos: NoDaBrigada[] = lugares
      .slice(0, LINHAS_DA_ARVORE)
      .map(({ unidadeId, edificacaoId, pessoas }) => {
        const u = unidades.get(unidadeId ?? "");
        const p = predios.get(edificacaoId ?? "");
        return {
          unidadeId,
          edificacaoId,
          tipo: edificacaoId ? "edificacao" : unidadeId ? "unidade" : "empresa",
          nivel: edificacaoId ? 2 : unidadeId ? 1 : 0,
          nome: p?.nome ?? u?.nome ?? null,
          unidadeNome: edificacaoId ? (u?.nome ?? null) : null,
          arquivado: Boolean(p?.arquivado || u?.arquivado),
          pessoas,
          cargos: cargosDe.get(chaveDe({ unidadeId, edificacaoId })) ?? [],
          cargosIncompletos:
            parouEm !== null &&
            (chaveDe({ unidadeId, edificacaoId }) === parouEm ||
              !cargosDe.has(chaveDe({ unidadeId, edificacaoId }))),
        } satisfies NoDaBrigada;
      });
    // A empresa primeiro; cada unidade seguida dos prédios dela, pelo nome.
    const nomeDaUnidade = (n: NoDaBrigada) =>
      unidades.get(n.unidadeId ?? "")?.nome ?? "";
    const ordem = (n: NoDaBrigada) =>
      n.tipo === "empresa" ? 0 : n.tipo === "unidade" ? 1 : 2;
    nos.sort(
      (a, b) =>
        Number(Boolean(a.unidadeId)) - Number(Boolean(b.unidadeId)) ||
        nomeDaUnidade(a).localeCompare(nomeDaUnidade(b), "pt-BR") ||
        (a.unidadeId ?? "").localeCompare(b.unidadeId ?? "") ||
        ordem(a) - ordem(b) ||
        (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"),
    );
    return {
      nos,
      /** Passou do que a árvore lê: há lugares ou cargos que não vieram. */
      cortado,
      /** Falso: a pessoa só vê os próprios cargos. */
      veOutrasPessoas: veOutrasPessoas(ator),
    };
  });
}

/**
 * O lugar existe e a pessoa tem o que ver nele? Lugar de outra empresa, que
 * não existe e em que ela não vê nada respondem igual: falso.
 */
async function alcanco(tx: Transacao, ator: Ator, lugar: Lugar) {
  const { unidadeId, edificacaoId } = lugar;
  if (edificacaoId) {
    // O prédio é daquela unidade: o par inventado não passa, nem o prédio
    // sem unidade.
    const { rows } = await tx.execute(sql`
      select 1 from ${edificacao}
       where id = ${edificacaoId} and unidade_id = ${unidadeId}`);
    if (rows.length === 0) return false;
  } else if (unidadeId) {
    const { rows } = await tx.execute(
      sql`select 1 from ${unidade} where id = ${unidadeId}`,
    );
    if (rows.length === 0) return false;
  }
  if (vejoABrigadaEm(ator, lugar)) return true;
  const { rows } = await tx.execute(sql`
    select 1 from ${atribuicaoCargo} ac
     where ac.membro_id = ${ator.membroId} and ${noLugar(lugar)} limit 1`);
  return rows.length > 0;
}

export type PessoaNoLugar = {
  membroId: string;
  nome: string;
  situacao: "ativo" | "convidado" | "suspenso";
  euMesmo: boolean;
  cargo: { id: string; nome: string };
};

export type FiltroDoLugar = {
  unidadeId?: string | null;
  edificacaoId?: string | null;
  cargoId?: string;
  /** Pedaço do nome. Só acha quem a pessoa já vê. */
  busca?: string;
  pagina?: number;
};

/**
 * Quem tem cargo dado exatamente neste lugar, por página, uma linha por pessoa
 * e cargo. Null para lugar que não existe ou em que a pessoa não vê nada.
 */
export async function pessoasDoLugar(ator: Ator, filtro: FiltroDoLugar = {}) {
  const unidadeId = filtro.unidadeId || null;
  const edificacaoId = filtro.edificacaoId || null;
  if (
    (unidadeId && !ehId(unidadeId)) ||
    (edificacaoId && !ehId(edificacaoId)) ||
    (filtro.cargoId !== undefined && !ehId(filtro.cargoId))
  ) {
    return null;
  }
  const lugar = { unidadeId, edificacaoId };
  const pagina =
    Number.isInteger(filtro.pagina) && (filtro.pagina as number) > 0
      ? Math.min(filtro.pagina as number, 10_000)
      : 1;
  const busca = lerBusca(filtro.busca);
  return comContexto(contextoDe(ator), async (tx) => {
    if (!(await alcanco(tx, ator, lugar))) return null;
    const nome = sql`coalesce(m.nome, u.name)`;
    const { rows } = await tx.execute(sql`
      select m.id as "membroId", ${nome} as nome, m.situacao,
             c.id as "cargoId", c.nome as "cargoNome",
             count(*) over ()::int as total
        from ${atribuicaoCargo} ac
        join ${cargo} c on c.id = ac.cargo_id
        join ${membro} m on m.id = ac.membro_id
        join ${user} u on u.id = m.usuario_id
       where ${noLugar(lugar)}
         and ${vejoNoBanco(ator)}
         and ${filtro.cargoId ? sql`c.id = ${filtro.cargoId}` : sql`true`}
         and ${busca ? sql`${nome} ilike ${padraoDaBusca(busca)}` : sql`true`}
       order by c.nome, c.id, ${nome}, m.id
       limit ${PESSOAS_POR_PAGINA + 1}
      offset ${(pagina - 1) * PESSOAS_POR_PAGINA}`);
    const linhas = rows as {
      membroId: string;
      nome: string;
      situacao: PessoaNoLugar["situacao"];
      cargoId: string;
      cargoNome: string;
      total: number;
    }[];
    return {
      pagina,
      /** Linhas de pessoa e cargo que o filtro alcança. Zero além do fim. */
      total: linhas[0]?.total ?? 0,
      temMais: linhas.length > PESSOAS_POR_PAGINA,
      itens: linhas.slice(0, PESSOAS_POR_PAGINA).map(
        (l): PessoaNoLugar => ({
          membroId: l.membroId,
          nome: l.nome,
          situacao: l.situacao,
          euMesmo: l.membroId === ator.membroId,
          cargo: { id: l.cargoId, nome: l.cargoNome },
        }),
      ),
    };
  });
}

/**
 * Os cargos de UMA pessoa, para a ficha dela: só os que quem pede vê, pela
 * mesma conta da árvore e das páginas (`vejoNoBanco`). O cargo que vale só em
 * outro lugar não sai. `lugarArquivado`: o prédio do cargo, ou a unidade dele,
 * está arquivado (a tela marca, como na árvore).
 */
export async function cargosDaPessoa(
  tx: Transacao,
  ator: Ator,
  pessoa: PessoaVista,
) {
  const { rows } = await tx.execute(sql`
      select c.id, c.nome,
             ac.unidade_id as "unidadeId", ac.edificacao_id as "edificacaoId",
             (p.arquivado_em is not null or u.arquivado_em is not null)
               as "lugarArquivado"
        from ${atribuicaoCargo} ac
        join ${cargo} c on c.id = ac.cargo_id
        left join ${edificacao} p on p.id = ac.edificacao_id
        left join ${unidade} u on u.id = coalesce(ac.unidade_id, p.unidade_id)
       where ac.membro_id = ${pessoa.id} and ${vejoNoBanco(ator)}
       order by c.nome, c.id, ac.unidade_id nulls first,
                ac.edificacao_id nulls first`);
  return rows as {
    id: string;
    nome: string;
    unidadeId: string | null;
    edificacaoId: string | null;
    lugarArquivado: boolean;
  }[];
}
