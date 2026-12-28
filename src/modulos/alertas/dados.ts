import "server-only";
import { and, eq, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { semLacoAninhado, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { descrever } from "@/modulos/equipamentos/atributos";
import { noAlcance as noAlcanceDeEquipamentos } from "@/modulos/equipamentos/comum";
import {
  type Data,
  limiteDoAviso,
  type Prazo,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { equipamento, prazo } from "@/modulos/equipamentos/schema";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao } from "@/modulos/organizacoes/schema";
import { noAlcance } from "@/modulos/rondas/comum";
import { mesDe, rondaAberta } from "@/modulos/rondas/regras";
import {
  checklist,
  falhaDispensada,
  inspecao,
  justificativa,
  naoConformidade,
  ronda,
} from "@/modulos/rondas/schema";
import type {
  Justificativa,
  NcAberta,
  PrazoEmAlerta,
  Problema,
} from "./regras";

// As leituras dos alertas e do painel, da empresa toda de uma vez, já cortadas
// pelo alcance de quem pergunta. Sem a permissão, a lista vem vazia.

export type Lugar = {
  unidadeId?: string;
  edificacaoId?: string;
  tipo?: Tipo;
};

/** Os filtros vêm do endereço: o que vier torto é ignorado. */
function doLugar({ unidadeId, edificacaoId, tipo }: Lugar) {
  return and(
    ehId(unidadeId) ? eq(edificacao.unidadeId, unidadeId) : undefined,
    ehId(edificacaoId) ? eq(equipamento.edificacaoId, edificacaoId) : undefined,
    TIPOS.some((t) => t === tipo)
      ? eq(equipamento.tipo, tipo as Tipo)
      : undefined,
  );
}

const DO_EQUIPAMENTO = {
  codigo: equipamento.codigo,
  tipo: equipamento.tipo,
  localId: equipamento.localId,
  edificacaoId: equipamento.edificacaoId,
  unidadeId: edificacao.unidadeId,
};

/** Um item por equipamento, mesmo com mais de um prazo. */
export async function prazosEmAlerta(
  tx: Transacao,
  ator: Ator,
  lugar: Lugar,
  hoje: Data,
): Promise<PrazoEmAlerta[]> {
  if (!pode(ator, "equipamentos.ver")) return [];
  const linhas = await tx
    .select({
      ...DO_EQUIPAMENTO,
      equipamentoId: equipamento.id,
      ordem: equipamento.codigoOrdem,
      atributos: equipamento.atributos,
      prazo: prazo.tipo,
      venceEm: prazo.venceEm,
    })
    .from(prazo)
    .innerJoin(equipamento, eq(equipamento.id, prazo.equipamentoId))
    .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
    .where(
      and(
        eq(prazo.ativo, true),
        or(isNull(prazo.venceEm), lte(prazo.venceEm, limiteDoAviso(hoje))),
        ne(equipamento.situacao, "retirado"),
        noAlcanceDeEquipamentos(ator, "equipamentos.ver"),
        doLugar(lugar),
      ),
    )
    // O mais antigo de cada equipamento vem primeiro.
    .orderBy(sql`${prazo.venceEm} asc nulls last`, prazo.tipo);
  const itens = new Map<string, PrazoEmAlerta>();
  for (const { prazo: qual, venceEm, atributos, ...l } of linhas) {
    let item = itens.get(l.equipamentoId);
    if (!item) {
      item = {
        ...l,
        descricao: descrever(l.tipo, atributos),
        vencido: null,
        breve: null,
        semData: [],
      };
      itens.set(l.equipamentoId, item);
    }
    const dele = qual as Prazo;
    if (!venceEm) item.semData.push(dele);
    else if (venceEm < hoje) item.vencido ??= { prazo: dele, venceEm };
    else item.breve ??= { prazo: dele, venceEm };
  }
  return [...itens.values()];
}

/**
 * O que os prazos somam ao resumo, sem trazer as linhas: cada equipamento uma
 * vez se tem prazo vencido, e outra se tem prazo a vencer. Sem data não entra.
 */
export async function contarPrazosEmAlerta(
  tx: Transacao,
  ator: Ator,
  hoje: Data,
): Promise<number> {
  if (!pode(ator, "equipamentos.ver")) return 0;
  const [{ n }] = await semLacoAninhado(tx, () =>
    tx
      .select({
        n: sql<number>`(count(distinct ${equipamento.id})
            filter (where ${prazo.venceEm} < ${hoje})
          + count(distinct ${equipamento.id})
            filter (where ${prazo.venceEm} >= ${hoje}))::int`,
      })
      .from(prazo)
      .innerJoin(equipamento, eq(equipamento.id, prazo.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(
        and(
          eq(prazo.ativo, true),
          // Prazo sem data fica fora: a comparação com nulo não é verdadeira.
          lte(prazo.venceEm, limiteDoAviso(hoje)),
          ne(equipamento.situacao, "retirado"),
          noAlcanceDeEquipamentos(ator, "equipamentos.ver"),
        ),
      ),
  );
  return n;
}

/** As abertas que viram alerta: fora do prazo ou graves, cada uma uma vez. */
export async function contarNcsEmAlerta(
  tx: Transacao,
  ator: Ator,
  hoje: Data,
): Promise<number> {
  if (!pode(ator, "nao_conformidades.ver")) return 0;
  const [{ n }] = await semLacoAninhado(tx, () =>
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(naoConformidade)
      .innerJoin(equipamento, eq(equipamento.id, naoConformidade.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(
        and(
          ne(naoConformidade.situacao, "concluida"),
          noAlcance(ator, "nao_conformidades.ver"),
          or(
            lt(naoConformidade.prazo, hoje),
            eq(naoConformidade.gravidade, "alta"),
          ),
        ),
      ),
  );
  return n;
}

/** Todas as abertas no alcance, com o mesmo corte da lista de não-conformidades. */
export async function ncsAbertas(
  tx: Transacao,
  ator: Ator,
  lugar: Lugar,
): Promise<NcAberta[]> {
  if (!pode(ator, "nao_conformidades.ver")) return [];
  return semLacoAninhado(tx, () =>
    tx
      .select({
        ...DO_EQUIPAMENTO,
        id: naoConformidade.id,
        numero: naoConformidade.numero,
        titulo: naoConformidade.titulo,
        gravidade: naoConformidade.gravidade,
        prazo: naoConformidade.prazo,
        responsavelId: naoConformidade.responsavelId,
        equipamentoId: equipamento.id,
      })
      .from(naoConformidade)
      .innerJoin(equipamento, eq(equipamento.id, naoConformidade.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(
        and(
          ne(naoConformidade.situacao, "concluida"),
          noAlcance(ator, "nao_conformidades.ver"),
          doLugar(lugar),
        ),
      ),
  );
}

/** As rondas em que ainda se mexe. */
export async function rondasAbertas(tx: Transacao, hoje: Data) {
  const doMes = await tx
    .select()
    .from(ronda)
    .where(eq(ronda.mes, mesDe(hoje)))
    .orderBy(ronda.tipo, ronda.id);
  return doMes.filter((r) => rondaAberta(r, hoje));
}

export async function justificativasEsperando(
  tx: Transacao,
  ator: Ator,
  lugar: Lugar,
  rondaIds: string[],
): Promise<Justificativa[]> {
  if (!pode(ator, "rondas.aceitar_justificativa") || rondaIds.length === 0) {
    return [];
  }
  return semLacoAninhado(tx, () =>
    tx
      .select({
        ...DO_EQUIPAMENTO,
        // O prédio onde a falta de acesso aconteceu, que decide quem responde.
        edificacaoId: justificativa.edificacaoId,
        // Onde o equipamento está hoje, que decide quem vê o endereço.
        edificacaoAtualId: equipamento.edificacaoId,
        id: justificativa.id,
        rondaId: justificativa.rondaId,
        equipamentoId: justificativa.equipamentoId,
        motivo: justificativa.motivo,
        em: justificativa.criadoEm,
        porUsuarioId: justificativa.porUsuarioId,
      })
      .from(justificativa)
      .innerJoin(equipamento, eq(equipamento.id, justificativa.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, justificativa.edificacaoId))
      .where(
        and(
          esperandoAceite(ator, rondaIds),
          ehId(lugar.unidadeId)
            ? eq(edificacao.unidadeId, lugar.unidadeId)
            : undefined,
          ehId(lugar.edificacaoId)
            ? eq(justificativa.edificacaoId, lugar.edificacaoId)
            : undefined,
          lugar.tipo ? eq(equipamento.tipo, lugar.tipo) : undefined,
        ),
      ),
  );
}

/** O alcance pelo prédio gravado no registro, e não pelo de hoje. */
function noAlcanceDoRegistro(
  ator: Ator,
  permissao: "rondas.aceitar_justificativa" | "nao_conformidades.abrir",
  coluna: typeof justificativa.edificacaoId | typeof inspecao.edificacaoId,
) {
  const concessoes = ator.concessoes.filter((c) => c.permissao === permissao);
  if (concessoes.some((c) => !c.unidadeId)) return undefined;
  if (concessoes.length === 0) return sql`false`;
  return or(
    ...concessoes.map((c) =>
      c.edificacaoId
        ? eq(coluna, c.edificacaoId)
        : eq(edificacao.unidadeId, c.unidadeId as string),
    ),
  );
}

/** As justificativas que quem pergunta pode aceitar e que ainda valem. */
function esperandoAceite(ator: Ator, rondaIds: string[]) {
  return and(
    inArray(justificativa.rondaId, rondaIds),
    eq(justificativa.situacao, "pendente"),
    noAlcanceDoRegistro(
      ator,
      "rondas.aceitar_justificativa",
      justificativa.edificacaoId,
    ),
    sql`not exists (select 1 from inspecao i
        where i.ronda_id = ${justificativa.rondaId}
          and i.equipamento_id = ${justificativa.equipamentoId}
          and i.substituida_por is null)`,
  );
}

/** As inspeções que valem, com item reprovado, onde a pessoa pode decidir. */
function comFalhaNaRonda(ator: Ator, rondaIds: string[]) {
  return and(
    inArray(inspecao.rondaId, rondaIds),
    isNull(inspecao.substituidaPor),
    sql`${inspecao.naoConformes} > 0`,
    noAlcanceDoRegistro(ator, "nao_conformidades.abrir", inspecao.edificacaoId),
  );
}

/**
 * Para o sino: quantas linhas `justificativasEsperando` e `problemasSemDecisao`
 * dariam, sem filtro, contadas no banco em uma consulta só e sem trazer linha.
 * A regra da falha está escrita duas vezes (aqui em SQL, abaixo em código): o
 * teste que compara o sino com o resumo passa por cada condição.
 */
export async function contarSemDecisao(
  tx: Transacao,
  ator: Ator,
  rondaIds: string[],
): Promise<number> {
  const aceita = pode(ator, "rondas.aceitar_justificativa");
  const abre = pode(ator, "nao_conformidades.abrir");
  if ((!aceita && !abre) || rondaIds.length === 0) return 0;

  const justificativas = sql`(select count(*) from ${justificativa}
    join ${equipamento} on ${equipamento.id} = ${justificativa.equipamentoId}
    join ${edificacao} on ${edificacao.id} = ${justificativa.edificacaoId}
    where ${esperandoAceite(ator, rondaIds)})`;
  // Falha é o item respondido "não conforme" que não é crítico (o crítico abre
  // a não-conformidade sozinho), sem não-conformidade aberta, ou concluída
  // depois da inspeção, e que ninguém dispensou. Os dois passos materializados
  // são pelo custo: a lista de itens se monta uma vez, e as respostas inteiras
  // não seguem para os cruzamentos.
  const falhas = sql`(with item as materialized (
      select c.tipo, c.versao, i ->> 'id' as id
        from ${checklist} c cross join lateral jsonb_array_elements(c.itens) i
       where not coalesce((i ->> 'critico')::boolean, false)),
    falha as materialized (
      select ${inspecao.id} as inspecao_id,
          ${inspecao.equipamentoId} as equipamento_id,
          ${inspecao.salvaEm} as em, ${inspecao.checklistVersao} as versao,
          ${equipamento.tipo} as tipo, r ->> 'itemId' as item_id
        from ${inspecao}
        join ${equipamento} on ${equipamento.id} = ${inspecao.equipamentoId}
        join ${edificacao} on ${edificacao.id} = ${inspecao.edificacaoId}
        cross join lateral jsonb_array_elements(${inspecao.respostas}) r
       where ${comFalhaNaRonda(ator, rondaIds)}
         and r ->> 'resposta' = 'nao_conforme')
    select count(*) from falha f
      join item on item.tipo = f.tipo and item.versao = f.versao
        and item.id = f.item_id
     where not exists (select 1 from ${naoConformidade} n
        where n.equipamento_id = f.equipamento_id and n.item_id = f.item_id
          and (n.concluida_em is null or n.concluida_em >= f.em))
       and not exists (select 1 from ${falhaDispensada} d
        where d.inspecao_id = f.inspecao_id and d.item_id = f.item_id))`;

  const { rows } = await semLacoAninhado(tx, () =>
    tx.execute<{ n: number }>(
      sql`select (${aceita ? justificativas : sql`0`}
        + ${abre ? falhas : sql`0`})::int as n`,
    ),
  );
  return rows[0].n;
}

/**
 * A mesma regra de `esperandoVoce`, na ronda: aqui para a empresa toda de uma
 * vez. Há um teste que compara as duas.
 */
export async function problemasSemDecisao(
  tx: Transacao,
  ator: Ator,
  lugar: Lugar,
  rondaIds: string[],
): Promise<Problema[]> {
  if (!pode(ator, "nao_conformidades.abrir") || rondaIds.length === 0) {
    return [];
  }
  const comFalha = await semLacoAninhado(tx, () =>
    tx
      .select({
        ...DO_EQUIPAMENTO,
        edificacaoId: inspecao.edificacaoId,
        edificacaoAtualId: equipamento.edificacaoId,
        inspecaoId: inspecao.id,
        rondaId: inspecao.rondaId,
        equipamentoId: inspecao.equipamentoId,
        versao: inspecao.checklistVersao,
        respostas: inspecao.respostas,
        em: inspecao.salvaEm,
      })
      .from(inspecao)
      .innerJoin(equipamento, eq(equipamento.id, inspecao.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, inspecao.edificacaoId))
      .where(
        and(
          comFalhaNaRonda(ator, rondaIds),
          ehId(lugar.unidadeId)
            ? eq(edificacao.unidadeId, lugar.unidadeId)
            : undefined,
          ehId(lugar.edificacaoId)
            ? eq(inspecao.edificacaoId, lugar.edificacaoId)
            : undefined,
          lugar.tipo ? eq(equipamento.tipo, lugar.tipo) : undefined,
        ),
      ),
  );
  if (comFalha.length === 0) return [];
  const dispensadas = new Set(
    (
      await tx
        .select()
        .from(falhaDispensada)
        .where(
          inArray(
            falhaDispensada.inspecaoId,
            comFalha.map((c) => c.inspecaoId),
          ),
        )
    ).map((d) => `${d.inspecaoId}:${d.itemId}`),
  );
  const ncs = Map.groupBy(
    await tx
      .select({
        equipamentoId: naoConformidade.equipamentoId,
        itemId: naoConformidade.itemId,
        concluidaEm: naoConformidade.concluidaEm,
      })
      .from(naoConformidade)
      .where(
        inArray(
          naoConformidade.equipamentoId,
          comFalha.map((c) => c.equipamentoId),
        ),
      ),
    (n) => n.equipamentoId,
  );
  const versoes = new Map(
    (await tx.select().from(checklist)).map((v) => [
      `${v.tipo}:${v.versao}`,
      new Map(v.itens.map((i) => [i.id, i])),
    ]),
  );
  return comFalha.flatMap(({ respostas, versao, ...c }) =>
    respostas.flatMap((r) => {
      const item = versoes.get(`${c.tipo}:${versao}`)?.get(r.itemId);
      if (r.resposta !== "nao_conforme" || !item || item.critico) return [];
      // Aberta, ou concluída depois desta inspeção: a falha já foi tratada.
      const tratada = ncs
        .get(c.equipamentoId)
        ?.some(
          (n) =>
            n.itemId === r.itemId &&
            (n.concluidaEm === null || n.concluidaEm >= c.em),
        );
      if (tratada || dispensadas.has(`${c.inspecaoId}:${r.itemId}`)) return [];
      return [{ ...c, itemId: r.itemId, problema: item.problema }];
    }),
  );
}
