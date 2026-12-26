import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { type AnyPgColumn, alias } from "drizzle-orm/pg-core";
import { semLacoAninhado, type Transacao } from "@/db/cliente";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import type { Ator } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { prediosQueVejo } from "@/modulos/regularizacao/comum";
import { prediosSemAvcb } from "@/modulos/regularizacao/consulta";
import {
  avisaAte,
  CHAVES_DAS_VISTORIAS,
  CHAVES_DOS_PROCESSOS,
  CHAVES_DOS_RESULTADOS,
  CHAVES_DOS_TIPOS,
  DE_REGULARIDADE,
  nomeDoDocumento,
  SITUACOES,
  SITUACOES_ABERTAS,
  SITUACOES_DO_PROCESSO,
  type SituacaoDoDocumento,
  type SituacaoDoProcesso,
  situacaoDoDocumento,
  TIPOS_DE_DOCUMENTO,
  TIPOS_DE_PROCESSO,
  type TipoDeDocumento,
  type TipoDeProcesso,
} from "@/modulos/regularizacao/regras";
import {
  documentoDeRegularizacao as documento,
  exigenciaDoProcesso as exigencia,
  processoDeRegularizacao as processo,
  vistoriaDoProcesso as vistoria,
} from "@/modulos/regularizacao/schema";
import {
  DA_SITUACAO_DO_DOCUMENTO,
  DA_SITUACAO_DO_PREDIO,
  type FiltrosDoRelatorio,
  SITUACOES_DA_EXIGENCIA_NO_RELATORIO,
  SITUACOES_DO_PREDIO_NO_RELATORIO,
  type SituacaoDoPredio,
} from "./tipos";

// As leituras da regularização. Quem chama (consulta.ts) já conferiu a
// permissão e os filtros; aqui cada linha sai só de prédio que a pessoa vê E
// onde gera relatório (`gera`). Nenhuma consulta por linha: o que é de cada
// processo vem de uma consulta só para todos.

type Tabela = { colunas: string[]; linhas: string[][]; total: number };
type Leitura = (
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
  gera: SQL | undefined,
) => Promise<Tabela>;

const dia = (d: Data | null | undefined) =>
  d ? d.split("-").reverse().join("/") : "";

/** Os prédios das linhas: o que a pessoa vê, onde gera e o que pediu. */
const predios = (ator: Ator, f: FiltrosDoRelatorio, gera: SQL | undefined) =>
  and(
    prediosQueVejo(ator),
    gera,
    f.unidadeId ? eq(edificacao.unidadeId, f.unidadeId) : undefined,
    f.edificacaoId ? eq(edificacao.id, f.edificacaoId) : undefined,
  );

/** O período sobre uma data (sem hora). Linha sem a data fica de fora. */
const periodo = (coluna: AnyPgColumn, { de, ate }: FiltrosDoRelatorio) =>
  and(de ? gte(coluna, de) : undefined, ate ? lte(coluna, ate) : undefined);

const LUGAR = [unidade.nome, unidade.id, edificacao.nome, edificacao.id];

const emVigor = and(
  isNull(documento.arquivadoEm),
  isNull(documento.substituidoPor),
);

/**
 * CÓPIA do corte de `regularizacao/consulta.ts`, que não o exporta. O teste do
 * relatório compara, situação por situação, com o que `listarDocumentos`
 * devolve: se o de lá mudar, ele falha.
 */
function daSituacao(situacao: SituacaoDoDocumento, hoje: Data) {
  const jaAvisa = or(
    ...CHAVES_DOS_TIPOS.map((t) =>
      and(eq(documento.tipo, t), lte(documento.venceEm, avisaAte(t, hoje))),
    ),
  );
  switch (situacao) {
    case "arquivado":
      return isNotNull(documento.arquivadoEm);
    case "substituido":
      return and(
        isNull(documento.arquivadoEm),
        isNotNull(documento.substituidoPor),
      );
    case "sem_vencimento":
      return and(emVigor, isNull(documento.venceEm));
    case "vencido":
      return and(emVigor, lt(documento.venceEm, hoje));
    case "breve":
      return and(emVigor, gte(documento.venceEm, hoje), jaAvisa);
    case "em_dia":
      return and(emVigor, gt(documento.venceEm, hoje), sql`not (${jaAvisa})`);
  }
}

export const documentos: Leitura = async (tx, ator, f, teto, gera) => {
  const hoje = hojeEmBrasilia();
  const tipo = CHAVES_DOS_TIPOS.find((t) => t === f.tipo);
  const situacao = SITUACOES.find((s) => s === f.situacao);
  const filtro = and(
    predios(ator, f, gera),
    tipo ? eq(documento.tipo, tipo) : undefined,
    situacao ? daSituacao(situacao, hoje) : emVigor,
    periodo(documento.venceEm, f),
  );
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: count() })
      .from(documento)
      .innerJoin(edificacao, eq(edificacao.id, documento.edificacaoId))
      .where(filtro),
  );
  const novo = alias(documento, "novo");
  const lidos = await semLacoAninhado(tx, () =>
    tx
      .select({
        d: documento,
        unidade: unidade.nome,
        edificacao: edificacao.nome,
        novoTipo: novo.tipo,
        novoNumero: novo.numero,
        protocolo: processo.protocolo,
      })
      .from(documento)
      .innerJoin(edificacao, eq(edificacao.id, documento.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      // Os dois do MESMO prédio: nome de documento ou protocolo de outro não
      // entra por esta porta.
      .leftJoin(
        novo,
        and(
          eq(novo.id, documento.substituidoPor),
          eq(novo.edificacaoId, documento.edificacaoId),
        ),
      )
      .leftJoin(
        processo,
        and(
          eq(processo.id, documento.processoId),
          eq(processo.edificacaoId, documento.edificacaoId),
        ),
      )
      .where(filtro)
      .orderBy(...LUGAR, documento.tipo, documento.venceEm, documento.id)
      .limit(teto),
  );
  return {
    colunas: [
      "Unidade",
      "Edificação",
      "Tipo",
      "Número",
      "Órgão",
      "Emitido em",
      "Vence em",
      "Situação",
      "Substituído por",
      "Protocolo do processo",
      "Observação",
    ],
    linhas: lidos.map(({ d, ...l }) => [
      l.unidade,
      l.edificacao,
      TIPOS_DE_DOCUMENTO[d.tipo as TipoDeDocumento],
      d.numero ?? "",
      d.orgao ?? "",
      dia(d.emitidoEm),
      dia(d.venceEm),
      DA_SITUACAO_DO_DOCUMENTO[
        situacaoDoDocumento(
          {
            tipo: d.tipo as TipoDeDocumento,
            venceEm: d.venceEm,
            substituido: Boolean(d.substituidoPor),
            arquivado: Boolean(d.arquivadoEm),
          },
          hoje,
        )
      ],
      l.novoTipo
        ? nomeDoDocumento({
            tipo: l.novoTipo as TipoDeDocumento,
            numero: l.novoNumero,
          })
        : "",
      l.protocolo ?? "",
      d.observacao ?? "",
    ]),
    total,
  };
};

export const processos: Leitura = async (tx, ator, f, teto, gera) => {
  const hoje = hojeEmBrasilia();
  const tipo = CHAVES_DOS_PROCESSOS.find((t) => t === f.tipo);
  const situacao = Object.keys(SITUACOES_DO_PROCESSO).find(
    (s) => s === f.situacao,
  );
  const filtro = and(
    predios(ator, f, gera),
    isNull(processo.arquivadoEm),
    tipo ? eq(processo.tipo, tipo) : undefined,
    situacao ? eq(processo.situacao, situacao) : undefined,
    periodo(processo.protocoladoEm, f),
  );
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: count() })
      .from(processo)
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .where(filtro),
  );
  const lidos = await semLacoAninhado(tx, () =>
    tx
      .select({
        p: processo,
        unidade: unidade.nome,
        edificacao: edificacao.nome,
        documentoId: documento.id,
        documentoNumero: documento.numero,
      })
      .from(processo)
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      // Um só por processo: o índice do banco garante.
      .leftJoin(
        documento,
        and(
          eq(documento.processoId, processo.id),
          eq(documento.edificacaoId, processo.edificacaoId),
          isNull(documento.arquivadoEm),
        ),
      )
      .where(filtro)
      .orderBy(...LUGAR, desc(processo.criadoEm), processo.id)
      .limit(teto),
  );
  const ids = lidos.map((l) => l.p.id);
  const exigencias = new Map(
    (
      await tx
        .select({
          processoId: exigencia.processoId,
          abertas: sql<number>`count(*)::int`,
          vencidas: sql<number>`(count(*) filter (where ${exigencia.prazo} < ${hoje}))::int`,
        })
        .from(exigencia)
        .where(
          and(
            inArray(exigencia.processoId, ids),
            isNull(exigencia.cumpridaEm),
            isNull(exigencia.arquivadoEm),
          ),
        )
        .groupBy(exigencia.processoId)
    ).map((e) => [e.processoId, e]),
  );
  const vistorias = await tx
    .select({
      processoId: vistoria.processoId,
      data: vistoria.data,
      tipo: vistoria.tipo,
      resultado: vistoria.resultado,
    })
    .from(vistoria)
    .where(and(inArray(vistoria.processoId, ids), isNull(vistoria.arquivadoEm)))
    .orderBy(asc(vistoria.data), asc(vistoria.criadoEm), asc(vistoria.id));
  // A mais antiga sem resposta (pode já ter passado) e a mais recente com.
  const proxima = new Map<string, (typeof vistorias)[number]>();
  const ultima = new Map<string, (typeof vistorias)[number]>();
  for (const v of vistorias) {
    if (v.resultado) ultima.set(v.processoId, v);
    else if (!proxima.has(v.processoId)) proxima.set(v.processoId, v);
  }
  return {
    colunas: [
      "Unidade",
      "Edificação",
      "Tipo",
      "Protocolo",
      "Órgão",
      "Protocolado em",
      "Situação",
      "Exigências abertas",
      "Exigências vencidas",
      "Próxima vistoria",
      "Tipo da vistoria",
      "Sem resposta",
      "Última vistoria",
      "Resultado",
      "Documento gerado",
    ],
    linhas: lidos.map(({ p, ...l }) => {
      const e = exigencias.get(p.id);
      const vem = proxima.get(p.id);
      const foi = ultima.get(p.id);
      return [
        l.unidade,
        l.edificacao,
        TIPOS_DE_PROCESSO[p.tipo as TipoDeProcesso],
        p.protocolo ?? "",
        p.orgao ?? "",
        dia(p.protocoladoEm),
        SITUACOES_DO_PROCESSO[p.situacao as SituacaoDoProcesso],
        String(e?.abertas ?? 0),
        String(e?.vencidas ?? 0),
        dia(vem?.data),
        vem ? CHAVES_DAS_VISTORIAS[vem.tipo] : "",
        vem ? (vem.data < hoje ? "Sim" : "Não") : "",
        dia(foi?.data),
        foi?.resultado ? CHAVES_DOS_RESULTADOS[foi.resultado] : "",
        l.documentoId
          ? nomeDoDocumento({
              tipo: p.tipo as TipoDeDocumento,
              numero: l.documentoNumero,
            })
          : "",
      ];
    }),
    total,
  };
};

export const exigencias: Leitura = async (tx, ator, f, teto, gera) => {
  const hoje = hojeEmBrasilia();
  const tipo = CHAVES_DOS_PROCESSOS.find((t) => t === f.tipo);
  const situacao = SITUACOES_DA_EXIGENCIA_NO_RELATORIO.find(
    (s) => s === f.situacao,
  );
  const filtro = and(
    predios(ator, f, gera),
    isNull(exigencia.arquivadoEm),
    isNull(processo.arquivadoEm),
    tipo ? eq(processo.tipo, tipo) : undefined,
    situacao === "cumprida" ? isNotNull(exigencia.cumpridaEm) : undefined,
    situacao === "aberta" || situacao === "vencida"
      ? isNull(exigencia.cumpridaEm)
      : undefined,
    situacao === "vencida" ? lt(exigencia.prazo, hoje) : undefined,
    periodo(exigencia.prazo, f),
  );
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: count() })
      .from(exigencia)
      .innerJoin(processo, eq(processo.id, exigencia.processoId))
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .where(filtro),
  );
  const lidas = await semLacoAninhado(tx, () =>
    tx
      .select({
        e: exigencia,
        tipo: processo.tipo,
        protocolo: processo.protocolo,
        situacaoDoProcesso: processo.situacao,
        unidade: unidade.nome,
        edificacao: edificacao.nome,
      })
      .from(exigencia)
      .innerJoin(processo, eq(processo.id, exigencia.processoId))
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(filtro)
      .orderBy(
        ...LUGAR,
        processo.id,
        exigencia.prazo,
        exigencia.criadoEm,
        exigencia.id,
      )
      .limit(teto),
  );
  return {
    colunas: [
      "Unidade",
      "Edificação",
      "Processo",
      "Protocolo",
      "Situação do processo",
      "Exigência",
      "Prazo",
      "Cumprida em",
      "Situação",
    ],
    linhas: lidas.map(({ e, ...l }) => [
      l.unidade,
      l.edificacao,
      TIPOS_DE_PROCESSO[l.tipo as TipoDeProcesso],
      l.protocolo ?? "",
      SITUACOES_DO_PROCESSO[l.situacaoDoProcesso as SituacaoDoProcesso],
      e.texto,
      dia(e.prazo),
      dia(e.cumpridaEm),
      e.cumpridaEm
        ? "Cumprida"
        : e.prazo && e.prazo < hoje
          ? "Vencida"
          : "Aberta",
    ]),
    total,
  };
};

/** Os que pedem providência. Dispensado não é irregular. */
const IRREGULARES: readonly SituacaoDoPredio[] = ["sem_documento", "vencido"];

/**
 * Uma linha por prédio em uso. Quem está "sem documento" é a regra do alerta
 * "sem AVCB" (`prediosSemAvcb`), importada. O número e o vencimento ela não
 * diz: a busca deles repete o "em vigor" do módulo da regularização, e o teste
 * compara os dois.
 */
export const situacaoDosPredios: Leitura = async (tx, ator, f, teto, gera) => {
  const hoje = hojeEmBrasilia();
  const situacao = SITUACOES_DO_PREDIO_NO_RELATORIO.find(
    (s) => s === f.situacao,
  );
  const lidos = await semLacoAninhado(tx, () =>
    tx
      .select({
        id: edificacao.id,
        unidade: unidade.nome,
        edificacao: edificacao.nome,
        dispensado: sql<boolean>`${edificacao.avcbDispensadoEm} is not null`,
      })
      .from(edificacao)
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          predios(ator, f, gera),
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
        ),
      )
      .orderBy(...LUGAR),
  );
  const ids = lidos.map((p) => p.id);
  const semDocumento = new Set(
    (await prediosSemAvcb(ator, {}, tx)).map((p) => p.edificacaoId),
  );
  // Com AVCB e CLCB juntos vale o que vence mais tarde (sem vencimento ganha):
  // a ordem do banco põe esse primeiro.
  const documentoDe = new Map<
    string,
    { tipo: string; numero: string | null; venceEm: Data | null }
  >();
  for (const d of await tx
    .select({
      predio: documento.edificacaoId,
      tipo: documento.tipo,
      numero: documento.numero,
      venceEm: documento.venceEm,
    })
    .from(documento)
    .where(
      and(
        inArray(documento.edificacaoId, ids),
        inArray(documento.tipo, [...DE_REGULARIDADE]),
        emVigor,
      ),
    )
    .orderBy(sql`${documento.venceEm} desc nulls first`, asc(documento.tipo))) {
    if (!documentoDe.has(d.predio)) documentoDe.set(d.predio, d);
  }
  const abertos = new Map<
    string,
    { tipo: string; situacao: string; protocolo: string | null }[]
  >();
  for (const p of await tx
    .select({
      predio: processo.edificacaoId,
      tipo: processo.tipo,
      situacao: processo.situacao,
      protocolo: processo.protocolo,
    })
    .from(processo)
    .where(
      and(
        inArray(processo.edificacaoId, ids),
        inArray(processo.situacao, [...SITUACOES_ABERTAS]),
        isNull(processo.arquivadoEm),
      ),
    )
    .orderBy(processo.tipo, processo.id)) {
    abertos.set(p.predio, [...(abertos.get(p.predio) ?? []), p]);
  }

  const todos = lidos.map((p) => {
    const d = semDocumento.has(p.id) ? undefined : documentoDe.get(p.id);
    const dele: SituacaoDoPredio = d
      ? (situacaoDoDocumento(
          {
            tipo: d.tipo as TipoDeDocumento,
            venceEm: d.venceEm,
            substituido: false,
            arquivado: false,
          },
          hoje,
        ) as SituacaoDoPredio)
      : p.dispensado && !semDocumento.has(p.id)
        ? "dispensado"
        : "sem_documento";
    return { ...p, dele, d, processos: abertos.get(p.id) ?? [] };
  });
  const filtrados = todos.filter((p) =>
    situacao === "irregulares"
      ? IRREGULARES.includes(p.dele)
      : !situacao || p.dele === situacao,
  );
  return {
    colunas: [
      "Unidade",
      "Edificação",
      "Situação",
      "Documento",
      "Número",
      "Vence em",
      "Processo em aberto",
      "Protocolo",
    ],
    linhas: filtrados.slice(0, teto).map((p) => [
      p.unidade,
      p.edificacao,
      DA_SITUACAO_DO_PREDIO[p.dele],
      p.d ? TIPOS_DE_DOCUMENTO[p.d.tipo as TipoDeDocumento] : "",
      p.d?.numero ?? "",
      dia(p.d?.venceEm),
      p.processos
        .map(
          (x) =>
            `${TIPOS_DE_PROCESSO[x.tipo as TipoDeProcesso]}: ${SITUACOES_DO_PROCESSO[x.situacao as SituacaoDoProcesso]}`,
        )
        .join("; "),
      p.processos
        .map((x) => x.protocolo)
        .filter(Boolean)
        .join("; "),
    ]),
    total: filtrados.length,
  };
};
