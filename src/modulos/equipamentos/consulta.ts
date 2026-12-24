import "server-only";
import { and, asc, count, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { local } from "@/modulos/estrutura/schema";
import { user } from "@/modulos/identidade/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import type { Atributos } from "./atributos";
import { proximoNumero } from "./cadastro";
import {
  caminhos,
  EDITAR,
  localAberto,
  noAlcance,
  RETIRAR,
  VER,
} from "./comum";
import {
  CADASTRO_POR_VEZ,
  type Data,
  diasEntre,
  type GrupoDePrazo,
  hojeEmBrasilia,
  limiteDoAviso,
  POR_PAGINA,
  type Prazo,
  pior,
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
  // O que a pessoa pode fazer, uma pergunta por edificação da página.
  const posso = new Map<string, { editar: boolean; retirar: boolean }>();
  for (const id of new Set(linhas.map((l) => l.q.edificacaoId))) {
    const alcance = await alcanceDaEdificacao(ator, id, tx);
    posso.set(id, {
      editar: Boolean(alcance && pode(ator, EDITAR, alcance)),
      retirar: Boolean(alcance && pode(ator, RETIRAR, alcance)),
    });
  }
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
      podeEditar: posso.get(q.edificacaoId)?.editar ?? false,
      podeRetirar: posso.get(q.edificacaoId)?.retirar ?? false,
    };
  });
}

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

/**
 * Uma página da lista de um tipo, o mais urgente primeiro. `contagens` ignora o
 * filtro de prazo: cada número é a quantidade de linhas que o atalho abre.
 *
 * `grupos` é diferente: conta cada equipamento uma vez só, com todos os filtros,
 * e soma `total`. `totalSemFiltro` é quantos há do tipo no alcance da pessoa,
 * para o "21 de 24"; com o filtro de retirados, são os retirados.
 */
export async function listarEquipamentos(
  ator: Ator,
  tipo: Tipo,
  filtros: Filtros = {},
  { pagina = 0, hoje = hojeEmBrasilia() } = {},
): Promise<{
  itens: Item[];
  total: number;
  temMais: boolean;
  contagens: { vencido: number; breve: number; sem_data: number };
  grupos: Record<GrupoDePrazo, number>;
  totalSemFiltro: number;
}> {
  // A lista também é lida por ação: o filtro pode vir torto do navegador.
  const situacao = SITUACOES.find((s) => s === filtros.situacao);
  const doPrazo = SITUACOES_DE_PRAZO.find((s) => s === filtros.prazo);
  // Sem caractere de controle: o Postgres recusa o nulo com erro.
  const busca =
    typeof filtros.busca === "string"
      ? filtros.busca
          .replace(/\p{Cc}/gu, "")
          .trim()
          .slice(0, 100)
      : "";
  const padrao = busca ? `%${busca.replace(/[\\%_]/g, "\\$&")}%` : null;
  const doTipo = and(eq(equipamento.tipo, tipo), noAlcance(ator, VER));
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
  const desde = lerPagina(pagina) * POR_PAGINA;

  return comContexto(contextoDe(ator), async (tx) => {
    const p = resumoDosPrazos(tx, hoje);
    const comPrazo = doPrazo ? COM_PRAZO[doPrazo](p) : undefined;
    const quantos = (s: SituacaoDePrazo) =>
      sql<number>`count(*) filter (where ${COM_PRAZO[s](p)})::int`;
    const noGrupo = (g: GrupoDePrazo) =>
      sql<number>`count(*) filter (where ${grupoNoBanco(p)} = ${g} and ${comPrazo ?? sql`true`})::int`;
    const [numeros] = await semLacoAninhado(tx, () =>
      tx
        .select({
          total: comPrazo
            ? sql<number>`count(*) filter (where ${comPrazo})::int`
            : count(),
          vencido: quantos("vencido"),
          breve: quantos("breve"),
          sem_data: quantos("sem_data"),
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
          sql`case when ${p.vencido} then 0 when ${p.breve} then 1 when ${p.semData} then 2 else 3 end`,
          sql`${p.proximo} asc nulls last`,
          sql`${equipamento.codigoOrdem} collate "C"`,
        )
        .limit(POR_PAGINA)
        .offset(desde),
    );

    const { total, vencido, breve, sem_data } = numeros;
    return {
      itens: await montarItens(tx, ator, linhas, hoje),
      total,
      temMais: desde + linhas.length < total,
      contagens: { vencido, breve, sem_data },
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
 * Itens pelos ids, para mostrar no alto os recém-criados que caem fora da
 * primeira página. Só o que a pessoa vê; no máximo um lote de cadastro.
 */
export async function equipamentosPorIds(
  ator: Ator,
  tipo: Tipo,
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
          eq(equipamento.tipo, tipo),
          ne(equipamento.situacao, "retirado"),
          noAlcance(ator, VER),
        ),
      )
      .orderBy(sql`${equipamento.codigoOrdem} collate "C"`);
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
      asc(unidade.id),
      asc(edificacao.ordem),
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
