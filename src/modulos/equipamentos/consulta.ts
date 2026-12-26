import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { leituraDividida, vez } from "@/modulos/comum/leitura-dividida";
import { local } from "@/modulos/estrutura/schema";
import { user } from "@/modulos/identidade/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import {
  alcanceDaEdificacao,
  alcanceDaLinha,
} from "@/modulos/organizacoes/servico";
import { noAlcance as noAlcanceDasRondas } from "@/modulos/rondas/comum";
import { inspecao } from "@/modulos/rondas/schema";
import type { Atributos } from "./atributos";
import { proximoNumero } from "./cadastro";
import {
  caminhos,
  EDITAR,
  ETIQUETAS,
  localAberto,
  noAlcance,
  RETIRAR,
  VER,
} from "./comum";
import {
  CADASTRO_POR_VEZ,
  type Data,
  diasEntre,
  GRUPOS_DE_PRAZO,
  type GrupoDePrazo,
  hojeEmBrasilia,
  lerOrdem,
  limiteDoAviso,
  type OrdemDaLista,
  POR_PAGINA,
  type Prazo,
  pior,
  SELECAO_POR_VEZ,
  SITUACOES,
  SITUACOES_DE_PRAZO,
  type Situacao,
  type SituacaoDePrazo,
  situacaoDoPrazo,
  TIPOS,
  type Tipo,
} from "./regras";
import { equipamento, equipamentoEvento, prazo } from "./schema";

export type PrazoNaTela = {
  tipo: Prazo;
  feitoEm: Data | null;
  venceEm: Data | null;
  /** Null no retirado: não conta prazo. */
  situacao: SituacaoDePrazo | null;
  /** Até o vencimento; negativo se já venceu. */
  dias: number | null;
};

export type Item = {
  id: string;
  tipo: Tipo;
  codigo: string;
  situacao: Situacao;
  versao: number;
  atributos: Atributos;
  referencia: string | null;
  unidade: { id: string; nome: string };
  edificacao: { id: string; nome: string };
  localId: string;
  /** Do pavimento até o local. */
  caminho: string[];
  prazos: PrazoNaTela[];
  /** O mais grave. Null: não tem prazo, ou está retirado. */
  pior: SituacaoDePrazo | null;
  grupo: GrupoDePrazo;
  podeEditar: boolean;
  podeRetirar: boolean;
  /** Pode imprimir a etiqueta dali. */
  podeEtiquetar: boolean;
};

/**
 * Os prazos de cada equipamento resumidos em uma linha, no banco. É LATERAL de
 * propósito: procura os prazos de um equipamento por vez, pelo índice. Juntando
 * com um agrupamento de todos, o Postgres sem estatística em dia achava que
 * havia uma linha só e levava minutos em uma empresa grande.
 */
function resumoDosPrazos(tx: Transacao, hoje: Data) {
  const limite = limiteDoAviso(hoje);
  return tx
    .select({
      temPrazo: sql<boolean>`count(*) > 0`.as("tem_prazo"),
      vencido:
        sql<boolean>`coalesce(bool_or(${prazo.venceEm} < ${hoje}), false)`.as(
          "vencido",
        ),
      breve:
        sql<boolean>`coalesce(bool_or(${prazo.venceEm} >= ${hoje} and ${prazo.venceEm} <= ${limite}), false)`.as(
          "breve",
        ),
      semData:
        sql<boolean>`coalesce(bool_or(${prazo.venceEm} is null), false)`.as(
          "sem_data",
        ),
      proximo: sql<Data | null>`min(${prazo.venceEm})`.as("proximo"),
    })
    .from(prazo)
    .where(
      and(
        eq(prazo.equipamentoId, equipamento.id),
        eq(prazo.ativo, true),
        // Retirado não conta prazo.
        ne(equipamento.situacao, "retirado"),
      ),
    )
    .as("p");
}

type Resumo = ReturnType<typeof resumoDosPrazos>;

const COM_PRAZO: Record<
  SituacaoDePrazo,
  (p: Resumo) => ReturnType<typeof sql>
> = {
  vencido: (p) => sql`${p.vencido}`,
  breve: (p) => sql`${p.breve}`,
  sem_data: (p) => sql`${p.semData}`,
  em_dia: (p) =>
    sql`(${p.temPrazo} and not ${p.vencido} and not ${p.breve} and not ${p.semData})`,
};

/** O mesmo corte de `Item.grupo`, feito no banco para poder contar. */
const grupoNoBanco = (p: Resumo) =>
  sql<GrupoDePrazo>`case when ${p.vencido} then 'vencido' when ${p.breve} then 'breve'
    when ${p.semData} then 'sem_data' when ${p.temPrazo} then 'em_dia'
    else 'sem_prazo' end`;

/** As linhas do banco viram o que a tela mostra. */
async function montarItens(
  tx: Transacao,
  ator: Ator,
  linhas: {
    q: typeof equipamento.$inferSelect;
    e: typeof edificacao.$inferSelect;
    u: typeof unidade.$inferSelect;
  }[],
  hoje: Data,
): Promise<Item[]> {
  if (linhas.length === 0) return [];
  const prazos = await tx
    .select()
    .from(prazo)
    .where(
      and(
        inArray(
          prazo.equipamentoId,
          linhas.map((l) => l.q.id),
        ),
        eq(prazo.ativo, true),
      ),
    )
    .orderBy(prazo.tipo);
  const nomes = await caminhos(
    tx,
    linhas.map((l) => l.q.localId),
  );
  return linhas.map(({ q, e, u }) => {
    const conta = q.situacao !== "retirado";
    const dele = prazos
      .filter((p) => p.equipamentoId === q.id)
      .map((p) => ({
        tipo: p.tipo,
        feitoEm: p.feitoEm,
        venceEm: p.venceEm,
        situacao: conta ? situacaoDoPrazo(p.venceEm, hoje) : null,
        dias: conta && p.venceEm ? diasEntre(hoje, p.venceEm) : null,
      }));
    const maisGrave = pior(dele.flatMap((p) => p.situacao ?? []));
    // A linha já diz em que unidade o prédio está: não se pergunta de novo.
    const ali = alcanceDaLinha(e);
    return {
      id: q.id,
      tipo: q.tipo,
      codigo: q.codigo,
      situacao: q.situacao,
      versao: q.versao,
      atributos: q.atributos,
      referencia: q.referencia,
      unidade: { id: u.id, nome: u.nome },
      edificacao: { id: e.id, nome: e.nome },
      localId: q.localId,
      caminho: nomes.get(q.localId) ?? [],
      prazos: dele,
      pior: maisGrave,
      grupo: maisGrave ?? "sem_prazo",
      podeEditar: pode(ator, EDITAR, ali),
      podeRetirar: pode(ator, RETIRAR, ali),
      podeEtiquetar: pode(ator, ETIQUETAS, ali),
    };
  });
}

/**
 * Quando cada equipamento foi inspecionado pela última vez: a inspeção que
 * vale (a substituída não conta), pela hora em que foi feita. Só para a página
 * que vai à tela.
 */
async function ultimasInspecoes(tx: Transacao, ator: Ator, ids: string[]) {
  if (ids.length === 0) return new Map<string, Date>();
  const linhas = await tx
    .select({
      equipamentoId: inspecao.equipamentoId,
      em: sql<Date>`max(coalesce(${inspecao.feitaEm}, ${inspecao.salvaEm}))`.mapWith(
        inspecao.salvaEm,
      ),
    })
    .from(inspecao)
    .where(
      and(
        // A empresa vem do isolamento; dita aqui, o banco usa o índice.
        eq(inspecao.organizacaoId, ator.organizacaoId),
        inArray(inspecao.equipamentoId, ids),
        isNull(inspecao.substituidaPor),
      ),
    )
    .groupBy(inspecao.equipamentoId);
  return new Map(linhas.map((l) => [l.equipamentoId, l.em]));
}

export type ItemDaLista = Item & {
  /**
   * Null: a pessoa não vê as rondas deste prédio (a ficha também não lhe
   * mostra as inspeções). `em` null: vê, e nunca foi inspecionado.
   */
  ultimaInspecao: { em: Date | null } | null;
};

/** A página vem do navegador: um número absurdo não pode virar erro no banco. */
const lerPagina = (pagina: number) =>
  Math.min(Math.max(0, Math.trunc(pagina) || 0), 100_000);

export type Filtros = {
  unidadeId?: string;
  edificacaoId?: string;
  /** Inclui o que está dentro dele. */
  localId?: string;
  /** Sem dizer: em uso e em manutenção. */
  situacao?: Situacao;
  prazo?: SituacaoDePrazo;
  /**
   * A aba: a situação do equipamento, que é a do pior prazo dele, a mesma da
   * etiqueta da linha. Cada equipamento está numa só. Diferente de `prazo`,
   * que acha quem tem ALGUM prazo naquela situação.
   */
  grupo?: GrupoDePrazo;
  /** Código, ponto de referência ou selo. */
  busca?: string;
};

function lugar({ unidadeId, edificacaoId, localId }: Filtros) {
  return and(
    ehId(unidadeId) ? eq(edificacao.unidadeId, unidadeId) : undefined,
    ehId(edificacaoId) ? eq(equipamento.edificacaoId, edificacaoId) : undefined,
    ehId(localId)
      ? sql`${equipamento.localId} in (
          with recursive dentro as (
            select id from ${local} where id = ${localId}
            union all
            select f.id from ${local} f join dentro d on f.pai_id = d.id
          )
          select id from dentro)`
      : undefined,
  );
}

/** Os filtros da lista viram condições: as mesmas para ler e para marcar. */
function condicoes(ator: Ator, tipo: Tipo | null, filtros: Filtros) {
  // A lista também é lida por ação: o filtro pode vir torto do navegador.
  const situacao = SITUACOES.find((s) => s === filtros.situacao);
  const doPrazo = SITUACOES_DE_PRAZO.find((s) => s === filtros.prazo);
  const doGrupo = GRUPOS_DE_PRAZO.find((g) => g === filtros.grupo);
  // Sem caractere de controle: o Postgres recusa o nulo com erro.
  const busca =
    typeof filtros.busca === "string"
      ? filtros.busca
          .replace(/\p{Cc}/gu, "")
          .trim()
          .slice(0, 100)
      : "";
  const padrao = busca ? `%${busca.replace(/[\\%_]/g, "\\$&")}%` : null;
  const doTipo = and(
    tipo ? eq(equipamento.tipo, tipo) : undefined,
    noAlcance(ator, VER),
  );
  const onde = and(
    doTipo,
    lugar(filtros),
    situacao
      ? eq(equipamento.situacao, situacao)
      : ne(equipamento.situacao, "retirado"),
    padrao
      ? or(
          sql`${equipamento.codigo} ilike ${padrao}`,
          sql`${equipamento.referencia} ilike ${padrao}`,
          sql`${equipamento.atributos}->>'selo' ilike ${padrao}`,
        )
      : undefined,
  );
  return { situacao, doPrazo, doGrupo, doTipo, onde };
}

/** A ordem das abas, que é a de `TIPOS`, e não a do nome interno. */
const ordemDoTipo = sql`array_position(array[${sql.raw(
  TIPOS.map((t) => `'${t}'`).join(","),
)}]::text[], ${equipamento.tipo})`;

/**
 * O mais urgente primeiro. Quem está em dia tem data e vem antes de quem não
 * tem prazo. O tipo e o id fecham a ordem, para as páginas não se cruzarem.
 */
const ordemDaLista = (p: Resumo) => [
  sql`case when ${p.vencido} then 0 when ${p.breve} then 1 when ${p.semData} then 2 else 3 end`,
  sql`${p.proximo} asc nulls last`,
  ordemDoTipo,
  sql`${equipamento.codigoOrdem} collate "C"`,
  asc(equipamento.id),
];

/**
 * A ordem que a pessoa escolheu clicando numa coluna. O código e o id fecham a
 * ordem, para as páginas não se cruzarem; quem não tem o dado vai para o fim
 * nos dois sentidos. A última inspeção só ordena onde a pessoa vê as rondas:
 * nos outros prédios vale como "sem dado", senão a ordem contaria o que a
 * coluna esconde.
 */
function ordemEscolhida(ator: Ator, p: Resumo, ordem: OrdemDaLista) {
  // O corte das rondas, o mesmo das telas de Rondas.
  const vejoRondas = noAlcanceDasRondas(ator, "rondas.ver");
  const ultima = sql`(select max(coalesce(i.feita_em, i.criado_em)) from ${inspecao} i
      where i.organizacao_id = ${equipamento.organizacaoId}
        and i.equipamento_id = ${equipamento.id} and i.substituida_por is null)`;
  const coluna = {
    codigo: sql`${equipamento.codigoOrdem} collate "C"`,
    tipo: ordemDoTipo,
    predio: sql`${edificacao.nome}`,
    prazo: sql`${p.proximo}`,
    inspecao: vejoRondas
      ? sql`case when ${vejoRondas} then ${ultima} end`
      : ultima,
  }[ordem.por];
  return [
    ordem.sentido === "desc"
      ? sql`${coluna} desc nulls last`
      : sql`${coluna} asc nulls last`,
    sql`${equipamento.codigoOrdem} collate "C"`,
    asc(equipamento.id),
  ];
}

/**
 * Uma página da lista de um tipo, ou de todos (`tipo` null), o mais urgente
 * primeiro, ou na ordem pedida em `ordem` (uma das colunas aceitas).
 * `contagens` ignora o filtro de prazo: cada número é a quantidade de
 * linhas que o atalho abre.
 *
 * `grupos` é diferente: conta cada equipamento uma vez só, com todos os filtros,
 * e soma `total`. `totalSemFiltro` é quantos há do tipo no alcance da pessoa,
 * para o "21 de 24"; com o filtro de retirados, são os retirados.
 */
export async function listarEquipamentos(
  ator: Ator,
  tipo: Tipo | null,
  filtros: Filtros = {},
  {
    pagina = 0,
    hoje = hojeEmBrasilia(),
    ordem,
  }: { pagina?: number; hoje?: Data; ordem?: OrdemDaLista | null } = {},
): Promise<{
  itens: ItemDaLista[];
  total: number;
  temMais: boolean;
  contagens: { vencido: number; breve: number; sem_data: number };
  /**
   * O que cada aba abre (o filtro `grupo`), sem os filtros de prazo: não muda
   * com a aba escolhida. Cada equipamento está numa só, a da etiqueta da
   * linha, e as cinco somam `todos`. `sem_prazo` é quem não tem etiqueta.
   */
  abas: Record<GrupoDePrazo | "todos", number>;
  grupos: Record<GrupoDePrazo, number>;
  totalSemFiltro: number;
}> {
  const { situacao, doPrazo, doGrupo, doTipo, onde } = condicoes(
    ator,
    tipo,
    filtros,
  );
  const desde = lerPagina(pagina) * POR_PAGINA;
  // Também é lida por ação: a ordem pode vir torta do navegador.
  const escolhida = lerOrdem(ordem);

  return comContexto(contextoDe(ator), async (tx) => {
    const p = resumoDosPrazos(tx, hoje);
    // Os dois filtros de prazo: o de "algum prazo assim" e o da aba.
    const comPrazo =
      doPrazo || doGrupo
        ? sql`(${doPrazo ? COM_PRAZO[doPrazo](p) : sql`true`} and ${
            doGrupo ? sql`${grupoNoBanco(p)} = ${doGrupo}` : sql`true`
          })`
        : undefined;
    const quantos = (s: SituacaoDePrazo) =>
      sql<number>`count(*) filter (where ${COM_PRAZO[s](p)})::int`;
    const noGrupo = (g: GrupoDePrazo) =>
      sql<number>`count(*) filter (where ${grupoNoBanco(p)} = ${g} and ${comPrazo ?? sql`true`})::int`;
    const naAba = (g: GrupoDePrazo) =>
      sql<number>`count(*) filter (where ${grupoNoBanco(p)} = ${g})::int`;
    const [numeros] = await semLacoAninhado(tx, () =>
      tx
        .select({
          total: comPrazo
            ? sql<number>`count(*) filter (where ${comPrazo})::int`
            : count(),
          todos: count(),
          vencido: quantos("vencido"),
          breve: quantos("breve"),
          sem_data: quantos("sem_data"),
          abaVencido: naAba("vencido"),
          abaBreve: naAba("breve"),
          abaSemData: naAba("sem_data"),
          abaEmDia: naAba("em_dia"),
          abaSemPrazo: naAba("sem_prazo"),
          grupoVencido: noGrupo("vencido"),
          grupoBreve: noGrupo("breve"),
          grupoSemData: noGrupo("sem_data"),
          grupoEmDia: noGrupo("em_dia"),
          grupoSemPrazo: noGrupo("sem_prazo"),
        })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .leftJoinLateral(p, sql`true`)
        .where(onde),
    );
    const [semFiltro] = await semLacoAninhado(tx, () =>
      tx
        .select({ total: count() })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .where(
          and(
            doTipo,
            situacao === "retirado"
              ? eq(equipamento.situacao, "retirado")
              : ne(equipamento.situacao, "retirado"),
          ),
        ),
    );

    const linhas = await semLacoAninhado(tx, () =>
      tx
        .select({ q: equipamento, e: edificacao, u: unidade })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
        .leftJoinLateral(p, sql`true`)
        .where(and(onde, comPrazo))
        .orderBy(
          ...(escolhida ? ordemEscolhida(ator, p, escolhida) : ordemDaLista(p)),
        )
        .limit(POR_PAGINA)
        .offset(desde),
    );

    const ultimas = await ultimasInspecoes(
      tx,
      ator,
      linhas
        .filter((l) => pode(ator, "rondas.ver", alcanceDaLinha(l.e)))
        .map((l) => l.q.id),
    );
    const { total, vencido, breve, sem_data } = numeros;
    return {
      itens: (await montarItens(tx, ator, linhas, hoje)).map((item, i) => ({
        ...item,
        ultimaInspecao: pode(ator, "rondas.ver", alcanceDaLinha(linhas[i].e))
          ? { em: ultimas.get(item.id) ?? null }
          : null,
      })),
      total,
      temMais: desde + linhas.length < total,
      contagens: { vencido, breve, sem_data },
      abas: {
        todos: numeros.todos,
        vencido: numeros.abaVencido,
        breve: numeros.abaBreve,
        sem_data: numeros.abaSemData,
        em_dia: numeros.abaEmDia,
        sem_prazo: numeros.abaSemPrazo,
      },
      grupos: {
        vencido: numeros.grupoVencido,
        breve: numeros.grupoBreve,
        sem_data: numeros.grupoSemData,
        em_dia: numeros.grupoEmDia,
        sem_prazo: numeros.grupoSemPrazo,
      },
      totalSemFiltro: semFiltro.total,
    };
  });
}

/**
 * "Marcar os 124": o que o filtro alcança e a pessoa pode pôr em algum lote
 * (editar ou etiquetar ali, e não retirado), na ordem da lista. Cada item diz o
 * que vale para ele, e a tela manda a cada ação só os dela. O teto é o menor dos
 * lotes: mover e registrar serviço recusam mais que isso.
 */
export async function equipamentosParaMarcar(
  ator: Ator,
  tipo: Tipo | null,
  filtros: Filtros = {},
  {
    hoje = hojeEmBrasilia(),
    ordem,
  }: { hoje?: Data; ordem?: OrdemDaLista | null } = {},
): Promise<{ itens: Item[]; total: number; passouDoTeto: boolean }> {
  const { doPrazo, doGrupo, onde } = condicoes(ator, tipo, filtros);
  // "Na ordem da lista": a mesma que a pessoa está vendo.
  const escolhida = lerOrdem(ordem);
  return comContexto(contextoDe(ator), async (tx) => {
    const p = resumoDosPrazos(tx, hoje);
    // Sem condição é a empresa inteira: `or` a descartaria e sobraria a outra.
    const editam = noAlcance(ator, EDITAR);
    const etiquetam = noAlcance(ator, ETIQUETAS);
    const marcaveis = and(
      onde,
      doPrazo ? COM_PRAZO[doPrazo](p) : undefined,
      doGrupo ? sql`${grupoNoBanco(p)} = ${doGrupo}` : undefined,
      editam && etiquetam ? or(editam, etiquetam) : undefined,
      ne(equipamento.situacao, "retirado"),
    );
    const [{ total }] = await semLacoAninhado(tx, () =>
      tx
        .select({ total: count() })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .leftJoinLateral(p, sql`true`)
        .where(marcaveis),
    );
    const linhas = await semLacoAninhado(tx, () =>
      tx
        .select({ q: equipamento, e: edificacao, u: unidade })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
        .leftJoinLateral(p, sql`true`)
        .where(marcaveis)
        .orderBy(
          ...(escolhida ? ordemEscolhida(ator, p, escolhida) : ordemDaLista(p)),
        )
        .limit(SELECAO_POR_VEZ),
    );
    return {
      itens: await montarItens(tx, ator, linhas, hoje),
      total,
      passouDoTeto: total > SELECAO_POR_VEZ,
    };
  });
}

/**
 * Itens pelos ids, para mostrar no alto os recém-criados que caem fora da
 * primeira página. Só o que a pessoa vê; no máximo um lote de cadastro.
 */
export async function equipamentosPorIds(
  ator: Ator,
  tipo: Tipo | null,
  ids: string[],
  hoje: Data = hojeEmBrasilia(),
): Promise<Item[]> {
  if (!Array.isArray(ids)) return [];
  const pedidos = ids.slice(0, CADASTRO_POR_VEZ).filter(ehId);
  if (pedidos.length === 0) return [];
  return comContexto(contextoDe(ator), async (tx) => {
    const linhas = await tx
      .select({ q: equipamento, e: edificacao, u: unidade })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          inArray(equipamento.id, pedidos),
          tipo ? eq(equipamento.tipo, tipo) : undefined,
          ne(equipamento.situacao, "retirado"),
          noAlcance(ator, VER),
        ),
      )
      .orderBy(ordemDoTipo, sql`${equipamento.codigoOrdem} collate "C"`);
    return montarItens(tx, ator, linhas, hoje);
  });
}

export type ResumoDoTipo = {
  tipo: Tipo;
  emUso: number;
  manutencao: number;
  /** Quantos têm algum prazo. Zero: o cartão não pode dizer "Em dia". */
  comPrazo: number;
  vencido: number;
  breve: number;
  sem_data: number;
};

/** Os seis cartões, sempre todos. */
export async function resumoPorTipo(
  ator: Ator,
  filtros: Pick<Filtros, "unidadeId" | "edificacaoId"> = {},
  hoje: Data = hojeEmBrasilia(),
): Promise<ResumoDoTipo[]> {
  const linhas = await comContexto(contextoDe(ator), async (tx) => {
    const p = resumoDosPrazos(tx, hoje);
    const quantos = (s: SituacaoDePrazo) =>
      sql<number>`count(*) filter (where ${COM_PRAZO[s](p)})::int`;
    return semLacoAninhado(tx, () =>
      tx
        .select({
          tipo: equipamento.tipo,
          emUso: sql<number>`count(*) filter (where ${equipamento.situacao} = 'em_uso')::int`,
          manutencao: sql<number>`count(*) filter (where ${equipamento.situacao} = 'manutencao')::int`,
          comPrazo: sql<number>`count(*) filter (where ${p.temPrazo})::int`,
          vencido: quantos("vencido"),
          breve: quantos("breve"),
          sem_data: quantos("sem_data"),
        })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .leftJoinLateral(p, sql`true`)
        .where(
          and(
            noAlcance(ator, VER),
            lugar(filtros),
            ne(equipamento.situacao, "retirado"),
          ),
        )
        .groupBy(equipamento.tipo),
    );
  });
  return TIPOS.map(
    (tipo) =>
      linhas.find((l) => l.tipo === tipo) ?? {
        tipo,
        emUso: 0,
        manutencao: 0,
        comPrazo: 0,
        vencido: 0,
        breve: 0,
        sem_data: 0,
      },
  );
}

export type PrazosDoPredio = Record<GrupoDePrazo, number> & { total: number };

/**
 * Quantos equipamentos há em cada prédio, por grupo de prazo, para o bloco
 * "Por prédio" do Início. Os grupos são os da lista (`grupoNoBanco`): cada
 * equipamento entra em um só, o mais grave, e a soma dá o total. Retirado não
 * entra. Só prédios em que a pessoa vê equipamentos; o que não tem nenhum não
 * vem (quem chama sabe se é zero ou se a pessoa não vê).
 */
export async function prazosPorEdificacao(
  tx: Transacao,
  ator: Ator,
  filtros: Pick<Filtros, "unidadeId"> = {},
  hoje: Data = hojeEmBrasilia(),
): Promise<Map<string, PrazosDoPredio>> {
  if (!pode(ator, VER)) return new Map();
  const p = resumoDosPrazos(tx, hoje);
  const noGrupo = (g: GrupoDePrazo) =>
    sql<number>`count(*) filter (where ${grupoNoBanco(p)} = ${g})::int`;
  const linhas = await semLacoAninhado(tx, () =>
    tx
      .select({
        edificacaoId: equipamento.edificacaoId,
        total: sql<number>`count(*)::int`,
        vencido: noGrupo("vencido"),
        breve: noGrupo("breve"),
        sem_data: noGrupo("sem_data"),
        em_dia: noGrupo("em_dia"),
        sem_prazo: noGrupo("sem_prazo"),
      })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .leftJoinLateral(p, sql`true`)
      .where(
        and(
          noAlcance(ator, VER),
          lugar(filtros),
          ne(equipamento.situacao, "retirado"),
        ),
      )
      .groupBy(equipamento.edificacaoId),
  );
  return new Map(linhas.map(({ edificacaoId, ...n }) => [edificacaoId, n]));
}

/**
 * Quantos prazos vencem em cada mês, de `de` a `ate` (os dois dias entram).
 * Conta PRAZOS: um equipamento com dois prazos no mês conta dois. Só prazo
 * ativo, de equipamento não retirado. Mês sem vencimento não vem.
 */
export async function vencimentosPorMes(
  tx: Transacao,
  ator: Ator,
  filtros: Pick<Filtros, "unidadeId">,
  de: Data,
  ate: Data,
): Promise<Map<string, number>> {
  if (!pode(ator, VER)) return new Map();
  // O formato vai escrito na consulta: como parâmetro, o Postgres não veria a
  // mesma expressão no select e no agrupamento.
  const mes = sql<string>`to_char(${prazo.venceEm}, ${sql.raw("'YYYY-MM'")})`;
  const linhas = await semLacoAninhado(tx, () =>
    tx
      .select({
        mes,
        prazos: sql<number>`count(*)::int`,
      })
      .from(prazo)
      .innerJoin(equipamento, eq(equipamento.id, prazo.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(
        and(
          eq(prazo.ativo, true),
          gte(prazo.venceEm, de),
          lte(prazo.venceEm, ate),
          ne(equipamento.situacao, "retirado"),
          noAlcance(ator, VER),
          lugar(filtros),
        ),
      )
      .groupBy(mes),
  );
  return new Map(linhas.map((l) => [l.mes, l.prazos]));
}

/**
 * Quantos equipamentos há em cada edificação em que a pessoa os vê, para a tela
 * de Estrutura. Prédio sem a chave: a pessoa não vê os dele, e não é zero.
 */
export function equipamentosPorEdificacao(
  ator: Ator,
): Promise<Record<string, { emUso: number; manutencao: number }>> {
  return comContexto(contextoDe(ator), async (tx) => {
    const predios = await edificacoesCom(tx, ator, "ver");
    const linhas = await semLacoAninhado(tx, () =>
      tx
        .select({
          edificacaoId: equipamento.edificacaoId,
          emUso: sql<number>`count(*) filter (where ${equipamento.situacao} = 'em_uso')::int`,
          manutencao: sql<number>`count(*) filter (where ${equipamento.situacao} = 'manutencao')::int`,
        })
        .from(equipamento)
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .where(noAlcance(ator, VER))
        .groupBy(equipamento.edificacaoId),
    );
    const achados = new Map(linhas.map((l) => [l.edificacaoId, l]));
    return Object.fromEntries(
      predios.map((p) => [
        p.id,
        {
          emUso: achados.get(p.id)?.emUso ?? 0,
          manutencao: achados.get(p.id)?.manutencao ?? 0,
        },
      ]),
    );
  });
}

export type Ficha = Item & {
  observacao: string | null;
  manutencao: { desde: Data; empresa: string | null } | null;
  retirada: { em: Data; motivo: string; observacao: string | null } | null;
  /** Para voltar ao uso, será preciso escolher outro. */
  localArquivado: boolean;
  /** A última impressão: se o código dela difere do atual, a ficha avisa. */
  etiqueta: { impressaEm: Date; codigo: string } | null;
};

async function linhaVisivel(tx: Transacao, ator: Ator, id: string) {
  const [linha] = await tx
    .select({ q: equipamento, e: edificacao, u: unidade })
    .from(equipamento)
    .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(and(eq(equipamento.id, id), noAlcance(ator, VER)));
  return linha;
}

/** Null se não existe, é de outra empresa ou está fora do alcance. */
export async function fichaDoEquipamento(
  ator: Ator,
  id: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<Ficha | null> {
  if (!ehId(id)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const linha = await linhaVisivel(tx, ator, id);
    if (!linha) return null;
    const [item] = await montarItens(tx, ator, [linha], hoje);
    const { q } = linha;
    return {
      ...item,
      observacao: q.observacao,
      manutencao: q.manutencaoDesde
        ? { desde: q.manutencaoDesde, empresa: q.manutencaoEmpresa }
        : null,
      retirada:
        q.retiradoEm && q.retiradoMotivo
          ? {
              em: q.retiradoEm,
              motivo: q.retiradoMotivo,
              observacao: q.retiradoObservacao,
            }
          : null,
      localArquivado: !(await localAberto(tx, q.localId)),
      etiqueta:
        q.etiquetaImpressaEm && q.etiquetaCodigo
          ? { impressaEm: q.etiquetaImpressaEm, codigo: q.etiquetaCodigo }
          : null,
    };
  });
}

export type Evento = {
  id: string;
  acao: string;
  dados: Record<string, unknown> | null;
  em: Date;
  /** Null para quem não vê as pessoas da brigada. */
  por: string | null;
};

/** O que cada permissão deixa ler no histórico; o resto é de quem vê o lugar. */
const PERMISSAO_DO_EVENTO: Record<
  string,
  "rondas.ver" | "nao_conformidades.ver"
> = {
  inspecionado: "rondas.ver",
  inspecionado_de_novo: "rondas.ver",
  nao_inspecionado: "rondas.ver",
  sem_acesso: "rondas.ver",
  justificativa_aceita: "rondas.ver",
  justificativa_recusada: "rondas.ver",
  nc_aberta: "nao_conformidades.ver",
  nc_concluida: "nao_conformidades.ver",
  nc_reaberta: "nao_conformidades.ver",
};

/** Do mais novo ao mais antigo, de 20 em 20. */
export async function historicoDoEquipamento(
  ator: Ator,
  id: string,
  { pagina = 0 } = {},
): Promise<{ eventos: Evento[]; temMais: boolean } | null> {
  if (!ehId(id)) return null;
  const desde = lerPagina(pagina) * 20;
  return comContexto(contextoDe(ator), async (tx) => {
    const linha = await linhaVisivel(tx, ator, id);
    if (!linha) return null;
    const alcance = await alcanceDaEdificacao(ator, linha.e.id, tx);
    const vePessoas = Boolean(alcance && pode(ator, "brigada.ver", alcance));
    const linhas = await tx
      .select({
        ev: equipamentoEvento,
        nome: membro.nome,
        daConta: user.name,
      })
      .from(equipamentoEvento)
      .leftJoin(user, eq(user.id, equipamentoEvento.atorUsuarioId))
      .leftJoin(
        membro,
        and(
          eq(membro.usuarioId, equipamentoEvento.atorUsuarioId),
          eq(membro.organizacaoId, equipamentoEvento.organizacaoId),
        ),
      )
      .where(eq(equipamentoEvento.equipamentoId, id))
      .orderBy(desc(equipamentoEvento.criadoEm), desc(equipamentoEvento.id))
      .limit(21)
      .offset(desde);
    return {
      eventos: linhas.slice(0, 20).map(({ ev, nome, daConta }) => ({
        id: ev.id,
        acao: ev.acao,
        // Sem a permissão, fica só que aconteceu: o resto não sai do servidor.
        dados:
          PERMISSAO_DO_EVENTO[ev.acao] &&
          !(alcance && pode(ator, PERMISSAO_DO_EVENTO[ev.acao], alcance))
            ? { oculto: true }
            : ev.dados,
        em: ev.criadoEm,
        por: vePessoas ? (nome ?? daConta) : null,
      })),
      temMais: linhas.length > 20,
    };
  });
}

/** A sugestão para "Primeiro código". Quem grava confere de novo. */
export async function proximoCodigo(
  ator: Ator,
  tipo: Tipo,
): Promise<string | null> {
  if (!pode(ator, EDITAR)) return null;
  return comContexto(contextoDe(ator), (tx) => proximoNumero(tx, tipo));
}

/** A última empresa de manutenção usada, para lembrar no diálogo. */
export async function ultimaEmpresa(ator: Ator): Promise<string | null> {
  if (!pode(ator, EDITAR)) return null;
  const [linha] = await comContexto(contextoDe(ator), (tx) =>
    tx
      .select({
        empresa: sql<string>`${equipamentoEvento.dados}->>'empresa'`,
      })
      .from(equipamentoEvento)
      .innerJoin(
        equipamento,
        eq(equipamento.id, equipamentoEvento.equipamentoId),
      )
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      // Só o fornecedor do que a pessoa cuida.
      .where(
        and(
          sql`${equipamentoEvento.dados}->>'empresa' is not null`,
          noAlcance(ator, EDITAR),
        ),
      )
      .orderBy(desc(equipamentoEvento.criadoEm))
      .limit(1),
  );
  return linha?.empresa ?? null;
}

/** O passo 3 do painel: há pelo menos um em uso ou em manutenção. */
export async function temEquipamento(ator: Ator): Promise<boolean> {
  const achados = await comContexto(contextoDe(ator), (tx) =>
    tx
      .select({ id: equipamento.id })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(and(noAlcance(ator, VER), ne(equipamento.situacao, "retirado")))
      .limit(1),
  );
  return achados.length > 0;
}

const PARA = { ver: VER, editar: EDITAR, excluir: RETIRAR } as const;
export type Para = keyof typeof PARA;

/** As edificações ativas em que a pessoa tem a permissão pedida. */
async function edificacoesCom(tx: Transacao, ator: Ator, para: Para) {
  const linhas = await tx
    .select({ e: edificacao, u: unidade })
    .from(edificacao)
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(
      sql`${edificacao.arquivadoEm} is null and ${unidade.arquivadoEm} is null`,
    )
    .orderBy(
      asc(unidade.ordem),
      asc(unidade.criadoEm),
      asc(unidade.id),
      asc(edificacao.ordem),
      asc(edificacao.criadoEm),
      asc(edificacao.id),
    );
  const concessoes = concessoesPara(ator, PARA[para]);
  return linhas
    .filter(({ e, u }) =>
      concessoes.some(
        (c) =>
          !c.unidadeId ||
          (c.unidadeId === u.id &&
            (!c.edificacaoId || c.edificacaoId === e.id)),
      ),
    )
    .map(({ e, u }) => ({
      id: e.id,
      nome: e.nome,
      unidadeId: u.id,
      unidade: u.nome,
    }));
}

/**
 * Para as opções dos filtros ("ver"), para cadastrar e mover ("editar") e para
 * voltar ao uso em outro lugar ("excluir"). Os locais de cada uma vêm de
 * `arvoreDaEdificacao`, uma por vez.
 */
export function edificacoesParaEquipamentos(
  ator: Ator,
  para: Para = "editar",
): Promise<{ id: string; nome: string; unidadeId: string; unidade: string }[]> {
  if (!Object.hasOwn(PARA, para)) return Promise.resolve([]);
  return comContexto(contextoDe(ator), (tx) => edificacoesCom(tx, ator, para));
}

export type LocalAchado = {
  id: string;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
  /** Do pavimento até o local. */
  caminho: string[];
};

const LOCAIS_NA_BUSCA = 20;
const PALAVRAS_NA_BUSCA = 10;
// O mesmo que `chaveDoNome`, mais barato: são milhares de nomes por leitura.
const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Os locais ativos de uma empresa, pelo pai (local ou edificação). */
type Arvore = Map<string, { id: string; nome: string; chave: string }[]>;

/**
 * Ler e preparar a árvore é o caro da busca, e é igual para a empresa inteira.
 * O isolamento do banco é só por empresa, então o resultado não depende de quem
 * pediu primeiro; o corte do que cada um alcança é feito por pedido.
 */
const dividirArvore = leituraDividida<Arvore>();

async function lerArvore(ator: Ator): Promise<Arvore> {
  const todos = await comContexto(contextoDe(ator), (tx) =>
    tx
      .select({
        id: local.id,
        paiId: local.paiId,
        edificacaoId: local.edificacaoId,
        nome: local.nome,
      })
      .from(local)
      .where(isNull(local.arquivadoEm))
      .orderBy(asc(local.ordem), asc(local.criadoEm), asc(local.id)),
  );
  const arvore: Arvore = new Map();
  for (const { id, paiId, edificacaoId, nome } of todos) {
    const pai = paiId ?? edificacaoId;
    const no = { id, nome, chave: semAcento(nome) };
    const irmaos = arvore.get(pai);
    if (irmaos) irmaos.push(no);
    else arvore.set(pai, [no]);
  }
  return arvore;
}

/**
 * Procurar local em todos os prédios em que a pessoa tem a permissão. Cada
 * palavra tem de aparecer na unidade, no prédio ou no caminho, sem olhar acento nem
 * maiúscula. Sem texto, vêm os primeiros, na ordem da estrutura. A árvore é
 * descida aqui: o que está dentro de um arquivado fica de fora.
 */
export async function procurarLocais(
  ator: Ator,
  texto = "",
  para: Para = "editar",
): Promise<{ locais: LocalAchado[]; temMais: boolean }> {
  const nada = { locais: [], temMais: false };
  if (typeof para !== "string" || !Object.hasOwn(PARA, para)) return nada;
  if (concessoesPara(ator, PARA[para]).length === 0) return nada;
  // Uma palavra não atravessa dois nomes: dá para conferir nome por nome.
  const palavras =
    typeof texto === "string"
      ? [...new Set(semAcento(texto.slice(0, 100)).split(/\s+/))]
          .filter(Boolean)
          .slice(0, PALAVRAS_NA_BUSCA)
      : [];
  const [arvore, predios] = await Promise.all([
    dividirArvore(ator.organizacaoId, "", () => lerArvore(ator)),
    comContexto(contextoDe(ator), (tx) => edificacoesCom(tx, ator, para)),
  ]);
  await vez();

  const locais: LocalAchado[] = [];
  let temMais = false;
  const caminho: string[] = [];
  const faltando = (palavrasAinda: string[], chave: string) =>
    palavrasAinda.length === 0
      ? palavrasAinda
      : palavrasAinda.filter((p) => !chave.includes(p));
  const descer = (
    predio: (typeof predios)[number],
    paiId: string,
    faltam: string[],
  ) => {
    for (const l of arvore.get(paiId) ?? []) {
      if (temMais) return;
      const resta = faltando(faltam, l.chave);
      caminho.push(l.nome);
      if (resta.length === 0) {
        if (locais.length === LOCAIS_NA_BUSCA) {
          temMais = true;
        } else {
          locais.push({
            id: l.id,
            unidadeId: predio.unidadeId,
            unidade: predio.unidade,
            edificacaoId: predio.id,
            edificacao: predio.nome,
            caminho: [...caminho],
          });
        }
      }
      descer(predio, l.id, resta);
      caminho.pop();
    }
  };
  for (const predio of predios) {
    // O nome da unidade também vale: quem tem "Filial" procura por ela. O
    // corte por alcance já veio nos prédios.
    const faltam = faltando(palavras, semAcento(predio.unidade));
    descer(predio, predio.id, faltando(faltam, semAcento(predio.nome)));
  }
  return { locais, temMais };
}
