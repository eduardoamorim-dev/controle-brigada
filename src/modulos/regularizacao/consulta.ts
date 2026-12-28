import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import {
  type Data,
  hojeEmBrasilia,
  somarDias,
} from "@/modulos/equipamentos/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { gereEm, prediosQueVejo, temRegularizacao, VER } from "./comum";
import {
  avisaAte,
  CHAVES_DOS_TIPOS,
  DE_REGULARIDADE,
  DIAS_DE_AVISO_DA_EXIGENCIA,
  DIAS_DE_AVISO_DA_VISTORIA,
  DOCUMENTOS_POR_PAGINA,
  nomeDoDocumento,
  PROCESSOS_POR_PAGINA,
  SITUACOES,
  SITUACOES_ABERTAS,
  type SituacaoDoDocumento,
  type SituacaoDoProcesso,
  situacaoDoDocumento,
  type TipoDeDocumento,
  type TipoDeProcesso,
  type TipoDeVistoria,
} from "./regras";
import {
  documentoDeRegularizacao as documento,
  exigenciaDoProcesso as exigencia,
  processoDeRegularizacao as processo,
  vistoriaDoProcesso as vistoria,
} from "./schema";

export { temRegularizacao };

const emVigor = and(
  isNull(documento.arquivadoEm),
  isNull(documento.substituidoPor),
);

/**
 * O prédio tem AVCB ou CLCB em vigor. Vencido conta como "tem": o vencimento
 * já é o alerta dele, e um prédio não aparece duas vezes. Pede a tabela
 * `edificacao` na consulta de fora.
 */
const comAvcb = (tx: Transacao) =>
  tx
    .select({ um: sql`1` })
    .from(documento)
    .where(
      and(
        eq(documento.edificacaoId, edificacao.id),
        inArray(documento.tipo, [...DE_REGULARIDADE]),
        emVigor,
      ),
    );

/**
 * "Já é aviso" no banco, com o prazo de cada tipo: a mesma conta de
 * `situacaoDoDocumento`, para a lista, os Alertas e o Painel.
 */
const jaAvisa = (hoje: Data) =>
  or(
    ...CHAVES_DOS_TIPOS.map((t) =>
      and(eq(documento.tipo, t), lte(documento.venceEm, avisaAte(t, hoje))),
    ),
  );

/** O corte de cada situação, igual ao de `situacaoDoDocumento`. */
function daSituacao(
  situacao: SituacaoDoDocumento,
  hoje: Data,
): SQL | undefined {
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
      return and(emVigor, gte(documento.venceEm, hoje), jaAvisa(hoje));
    case "em_dia":
      return and(
        emVigor,
        gt(documento.venceEm, hoje),
        sql`not (${jaAvisa(hoje)})`,
      );
  }
}

/** Como o prédio está quanto ao AVCB ou CLCB. */
export type SituacaoDoAvcb = "tem" | "falta" | "dispensado";

const emAberto = inArray(processo.situacao, [...SITUACOES_ABERTAS]);

const anda = (p: { situacao: string; arquivadoEm: Date | null }) =>
  !p.arquivadoEm &&
  (SITUACOES_ABERTAS as readonly string[]).includes(p.situacao);

export type ProcessoNaLista = {
  id: string;
  versao: number;
  tipo: TipoDeProcesso;
  situacao: SituacaoDoProcesso;
  protocolo: string | null;
  orgao: string | null;
  protocoladoEm: Data | null;
  edificacaoId: string;
  edificacao: string;
  unidadeId: string;
  unidade: string;
  /** A pessoa pode mudar e arquivar este. */
  gerir: boolean;
  arquivado: boolean;
  /** O documento não arquivado que saiu dele. */
  documento: { id: string; versao: number; nome: string } | null;
  /** Concluído, sem documento, em prédio em uso e a pessoa cuida. */
  podeRegistrarDocumento: boolean;
  /** Concluído, sem documento e a pessoa cuida. Vale em prédio arquivado. */
  podeLigarDocumento: boolean;
  /** Tem documento e a pessoa cuida: pode soltá-lo, em qualquer estado. */
  podeDesligarDocumento: boolean;
  /** Em aberto e com exigência por cumprir. */
  comExigencia: boolean;
  /** Em aberto e com vistoria sem resultado. */
  aguardandoVistoria: boolean;
};

export type FiltrosDeProcessos = {
  unidadeId?: string;
  edificacaoId?: string;
  /** "todos" traz também os arquivados. */
  situacao?: string;
  pagina?: number;
};

/**
 * Os processos dos prédios que a pessoa vê, os em aberto primeiro. O corte de
 * quem vê vai no banco, como nos documentos.
 */
export async function listarProcessos(
  ator: Ator,
  filtros: FiltrosDeProcessos = {},
) {
  if (!temRegularizacao(ator)) throw new AcessoNegado(VER);
  const id = (v: unknown) => (ehId(v) ? v.toLowerCase() : undefined);
  const unidadeId = id(filtros.unidadeId);
  const edificacaoId = id(filtros.edificacaoId);
  const pagina = Math.min(
    Math.max(0, Math.trunc(filtros.pagina ?? 0) || 0),
    100_000,
  );
  return comContexto(contextoDe(ator), async (tx) => {
    const onde = and(
      prediosQueVejo(ator),
      unidadeId ? eq(edificacao.unidadeId, unidadeId) : undefined,
      edificacaoId ? eq(edificacao.id, edificacaoId) : undefined,
      filtros.situacao === "todos" ? undefined : isNull(processo.arquivadoEm),
    );
    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(processo)
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .where(onde);
    const itens = await lerProcessos(tx, ator, onde, pagina);
    return {
      itens,
      total,
      temMais: (pagina + 1) * PROCESSOS_POR_PAGINA < total,
    };
  });
}

/** As linhas como a lista as mostra. `onde` já traz o corte de quem vê. */
async function lerProcessos(
  tx: Transacao,
  ator: Ator,
  onde: SQL | undefined,
  pagina = 0,
): Promise<ProcessoNaLista[]> {
  const linhas = await tx
    .select({
      p: processo,
      edificacao: edificacao.nome,
      unidadeId: unidade.id,
      unidade: unidade.nome,
      // Perguntas dentro da mesma consulta: uma por marca, não por linha.
      comExigencia: sql<boolean>`${exists(
        tx
          .select({ um: sql`1` })
          .from(exigencia)
          .where(
            and(
              eq(exigencia.processoId, processo.id),
              isNull(exigencia.cumpridaEm),
              isNull(exigencia.arquivadoEm),
            ),
          ),
      )}`,
      aguardandoVistoria: sql<boolean>`${exists(
        tx
          .select({ um: sql`1` })
          .from(vistoria)
          .where(
            and(
              eq(vistoria.processoId, processo.id),
              isNull(vistoria.resultado),
              isNull(vistoria.arquivadoEm),
            ),
          ),
      )}`,
      documentoId: documento.id,
      documentoNumero: documento.numero,
      documentoVersao: documento.versao,
      predioArquivado: sql<boolean>`${edificacao.arquivadoEm} is not null or ${unidade.arquivadoEm} is not null`,
    })
    .from(processo)
    .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    // Um só por processo: o índice do banco garante.
    .leftJoin(
      documento,
      and(eq(documento.processoId, processo.id), isNull(documento.arquivadoEm)),
    )
    .where(onde)
    .orderBy(
      sql`(${processo.arquivadoEm} is null and ${emAberto}) desc`,
      desc(processo.criadoEm),
      asc(processo.id),
    )
    .limit(PROCESSOS_POR_PAGINA)
    .offset(pagina * PROCESSOS_POR_PAGINA);
  const itens = linhas.map(
    ({ p, ...l }): ProcessoNaLista => ({
      id: p.id,
      versao: p.versao,
      tipo: p.tipo as TipoDeProcesso,
      situacao: p.situacao as SituacaoDoProcesso,
      protocolo: p.protocolo,
      orgao: p.orgao,
      protocoladoEm: p.protocoladoEm,
      edificacaoId: p.edificacaoId,
      edificacao: l.edificacao,
      unidadeId: l.unidadeId,
      unidade: l.unidade,
      gerir: gereEm(ator, {
        unidadeId: l.unidadeId,
        edificacaoId: p.edificacaoId,
      }),
      arquivado: Boolean(p.arquivadoEm),
      // Processo fechado ou guardado não espera mais nada.
      comExigencia: anda(p) && l.comExigencia,
      aguardandoVistoria: anda(p) && l.aguardandoVistoria,
      documento: l.documentoId
        ? {
            id: l.documentoId,
            versao: l.documentoVersao as number,
            nome: nomeDoDocumento({
              tipo: p.tipo as TipoDeDocumento,
              numero: l.documentoNumero,
            }),
          }
        : null,
      podeDesligarDocumento:
        Boolean(l.documentoId) &&
        gereEm(ator, {
          unidadeId: l.unidadeId,
          edificacaoId: p.edificacaoId,
        }),
      podeLigarDocumento:
        !l.documentoId &&
        !p.arquivadoEm &&
        p.situacao === "concluido" &&
        gereEm(ator, {
          unidadeId: l.unidadeId,
          edificacaoId: p.edificacaoId,
        }),
      podeRegistrarDocumento:
        !l.documentoId &&
        !p.arquivadoEm &&
        !l.predioArquivado &&
        p.situacao === "concluido" &&
        gereEm(ator, {
          unidadeId: l.unidadeId,
          edificacaoId: p.edificacaoId,
        }),
    }),
  );
  return itens;
}

/**
 * Um processo pelo id, arquivado ou não, para a janela aberta por um link.
 * Null nos mesmos casos de `documentoPeloId`.
 */
export async function processoPeloId(
  ator: Ator,
  processoId: string,
): Promise<ProcessoNaLista | null> {
  if (!temRegularizacao(ator) || !ehId(processoId)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [achado] = await lerProcessos(
      tx,
      ator,
      and(prediosQueVejo(ator), eq(processo.id, processoId)),
    );
    return achado ?? null;
  });
}

export type ExigenciaQueVence = {
  id: string;
  texto: string;
  prazo: Data;
  vencida: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/**
 * As exigências abertas com o prazo passado ou chegando, só de processo em
 * aberto e de prédio em uso que a pessoa vê. Para os Alertas e o Painel.
 */
export async function exigenciasQueVencem(
  ator: Ator,
  lugar: { unidadeId?: string; edificacaoId?: string } = {},
  hoje: Data = hojeEmBrasilia(),
  executor?: Transacao,
): Promise<ExigenciaQueVence[]> {
  if (!temRegularizacao(ator)) return [];
  const ler = async (tx: Transacao) => {
    const linhas = await tx
      .select({
        id: exigencia.id,
        texto: exigencia.texto,
        prazo: exigencia.prazo,
        unidadeId: unidade.id,
        unidade: unidade.nome,
        edificacaoId: edificacao.id,
        edificacao: edificacao.nome,
      })
      .from(exigencia)
      .innerJoin(processo, eq(processo.id, exigencia.processoId))
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          prediosQueVejo(ator),
          isNull(exigencia.cumpridaEm),
          isNull(exigencia.arquivadoEm),
          lte(exigencia.prazo, somarDias(hoje, DIAS_DE_AVISO_DA_EXIGENCIA)),
          emAberto,
          isNull(processo.arquivadoEm),
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
          lugar.unidadeId ? eq(unidade.id, lugar.unidadeId) : undefined,
          lugar.edificacaoId
            ? eq(edificacao.id, lugar.edificacaoId)
            : undefined,
        ),
      )
      .orderBy(exigencia.prazo, exigencia.id);
    return linhas.flatMap((l) =>
      l.prazo ? [{ ...l, prazo: l.prazo, vencida: l.prazo < hoje }] : [],
    );
  };
  return executor ? ler(executor) : comContexto(contextoDe(ator), ler);
}

export type VistoriaPorVir = {
  id: string;
  tipo: TipoDeVistoria;
  data: Data;
  /** A data passou e ninguém disse o resultado. */
  atrasada: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/**
 * As vistorias sem resultado, marcadas até daqui a quinze dias ou já passadas,
 * só de processo em aberto e de prédio em uso que a pessoa vê.
 */
export async function vistoriasSemResultado(
  ator: Ator,
  lugar: { unidadeId?: string; edificacaoId?: string } = {},
  hoje: Data = hojeEmBrasilia(),
  executor?: Transacao,
): Promise<VistoriaPorVir[]> {
  if (!temRegularizacao(ator)) return [];
  const ler = async (tx: Transacao) => {
    const linhas = await tx
      .select({
        id: vistoria.id,
        tipo: vistoria.tipo,
        data: vistoria.data,
        unidadeId: unidade.id,
        unidade: unidade.nome,
        edificacaoId: edificacao.id,
        edificacao: edificacao.nome,
      })
      .from(vistoria)
      .innerJoin(processo, eq(processo.id, vistoria.processoId))
      .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          prediosQueVejo(ator),
          isNull(vistoria.resultado),
          isNull(vistoria.arquivadoEm),
          lte(vistoria.data, somarDias(hoje, DIAS_DE_AVISO_DA_VISTORIA)),
          emAberto,
          isNull(processo.arquivadoEm),
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
          lugar.unidadeId ? eq(unidade.id, lugar.unidadeId) : undefined,
          lugar.edificacaoId
            ? eq(edificacao.id, lugar.edificacaoId)
            : undefined,
        ),
      )
      .orderBy(vistoria.data, vistoria.id);
    return linhas.map((l) => ({ ...l, atrasada: l.data < hoje }));
  };
  return executor ? ler(executor) : comContexto(contextoDe(ator), ler);
}

export type FiltrosDeDocumentos = {
  unidadeId?: string;
  edificacaoId?: string;
  tipo?: string;
  /** Uma de SITUACOES, ou "todos". Sem nada: só os em vigor. */
  situacao?: string;
  pagina?: number;
};

export type DocumentoNaLista = {
  id: string;
  versao: number;
  tipo: TipoDeDocumento;
  numero: string | null;
  orgao: string | null;
  emitidoEm: Data | null;
  venceEm: Data | null;
  observacao: string | null;
  situacao: SituacaoDoDocumento;
  edificacaoId: string;
  edificacao: string;
  unidadeId: string;
  unidade: string;
  /** A pessoa pode editar, arquivar e reativar este. */
  gerir: boolean;
  /** O que entrou no lugar deste. */
  substituidoPor: { id: string; nome: string } | null;
  /** O processo de que ele saiu. */
  processo: { id: string; protocolo: string | null } | null;
};

/**
 * Os documentos dos prédios que a pessoa vê, com a situação pronta. O corte de
 * quem vê vai no banco: de prédio fora do alcance nada sai, nem a contagem.
 */
export async function listarDocumentos(
  ator: Ator,
  filtros: FiltrosDeDocumentos = {},
  hoje: Data = hojeEmBrasilia(),
) {
  if (!temRegularizacao(ator)) throw new AcessoNegado(VER);
  const id = (v: unknown) => (ehId(v) ? v.toLowerCase() : undefined);
  const unidadeId = id(filtros.unidadeId);
  const edificacaoId = id(filtros.edificacaoId);
  const tipo = CHAVES_DOS_TIPOS.find((t) => t === filtros.tipo);
  const situacao = SITUACOES.find((s) => s === filtros.situacao);
  const pagina = Math.min(
    Math.max(0, Math.trunc(filtros.pagina ?? 0) || 0),
    100_000,
  );

  return comContexto(contextoDe(ator), async (tx) => {
    const onde = and(
      prediosQueVejo(ator),
      unidadeId ? eq(edificacao.unidadeId, unidadeId) : undefined,
      edificacaoId ? eq(edificacao.id, edificacaoId) : undefined,
      tipo ? eq(documento.tipo, tipo) : undefined,
      situacao
        ? daSituacao(situacao, hoje)
        : filtros.situacao === "todos"
          ? undefined
          : emVigor,
    );
    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(documento)
      .innerJoin(edificacao, eq(edificacao.id, documento.edificacaoId))
      .where(onde);
    const itens = await lerDocumentos(tx, ator, onde, hoje, pagina);

    return {
      itens,
      total,
      temMais: (pagina + 1) * DOCUMENTOS_POR_PAGINA < total,
      edificacoes: await prediosDaPessoa(tx, ator),
    };
  });
}

/** As linhas como a lista as mostra. `onde` já traz o corte de quem vê. */
async function lerDocumentos(
  tx: Transacao,
  ator: Ator,
  onde: SQL | undefined,
  hoje: Data,
  pagina = 0,
): Promise<DocumentoNaLista[]> {
  const novo = alias(documento, "novo");
  const linhas = await tx
    .select({
      doc: documento,
      edificacao: edificacao.nome,
      unidadeId: unidade.id,
      unidade: unidade.nome,
      novoTipo: novo.tipo,
      novoNumero: novo.numero,
      protocolo: processo.protocolo,
    })
    .from(documento)
    .innerJoin(edificacao, eq(edificacao.id, documento.edificacaoId))
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .leftJoin(novo, eq(novo.id, documento.substituidoPor))
    .leftJoin(processo, eq(processo.id, documento.processoId))
    .where(onde)
    // Primeiro o que vence antes; sem vencimento, por último. O id desempata:
    // sem ele a página mudaria conforme o caminho do banco.
    .orderBy(
      sql`${documento.venceEm} asc nulls last`,
      desc(documento.criadoEm),
      asc(documento.id),
    )
    .limit(DOCUMENTOS_POR_PAGINA)
    .offset(pagina * DOCUMENTOS_POR_PAGINA);

  const itens = linhas.map(({ doc, ...l }): DocumentoNaLista => {
    const tipo = doc.tipo as TipoDeDocumento;
    return {
      id: doc.id,
      versao: doc.versao,
      tipo,
      numero: doc.numero,
      orgao: doc.orgao,
      emitidoEm: doc.emitidoEm,
      venceEm: doc.venceEm,
      observacao: doc.observacao,
      situacao: situacaoDoDocumento(
        {
          tipo,
          venceEm: doc.venceEm,
          substituido: Boolean(doc.substituidoPor),
          arquivado: Boolean(doc.arquivadoEm),
        },
        hoje,
      ),
      edificacaoId: doc.edificacaoId,
      edificacao: l.edificacao,
      unidadeId: l.unidadeId,
      unidade: l.unidade,
      gerir: gereEm(ator, {
        unidadeId: l.unidadeId,
        edificacaoId: doc.edificacaoId,
      }),
      processo: doc.processoId
        ? { id: doc.processoId, protocolo: l.protocolo }
        : null,
      // O novo é do mesmo prédio: quem vê este vê aquele.
      substituidoPor:
        doc.substituidoPor && l.novoTipo
          ? {
              id: doc.substituidoPor,
              nome: nomeDoDocumento({
                tipo: l.novoTipo as TipoDeDocumento,
                numero: l.novoNumero,
              }),
            }
          : null,
    };
  });
  return itens;
}

/**
 * Um documento pelo id, para a janela aberta por um link, esteja ele na página
 * da lista ou não, em vigor ou não. Null: id torto, inexistente, de outra
 * empresa ou de prédio que a pessoa não vê, tudo igual.
 */
export async function documentoPeloId(
  ator: Ator,
  documentoId: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<DocumentoNaLista | null> {
  if (!temRegularizacao(ator) || !ehId(documentoId)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [achado] = await lerDocumentos(
      tx,
      ator,
      and(prediosQueVejo(ator), eq(documento.id, documentoId)),
      hoje,
    );
    return achado ?? null;
  });
}

/** Os prédios em que a pessoa vê documentos, e em quais pode registrar. */
async function prediosDaPessoa(tx: Transacao, ator: Ator) {
  const predios = await tx
    .select({
      id: edificacao.id,
      nome: edificacao.nome,
      unidadeId: unidade.id,
      unidade: unidade.nome,
      arquivada: sql<boolean>`${edificacao.arquivadoEm} is not null or ${unidade.arquivadoEm} is not null`,
      dispensado: sql<boolean>`${edificacao.avcbDispensadoEm} is not null`,
      temAvcb: sql<boolean>`exists (${comAvcb(tx)})`,
    })
    .from(edificacao)
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(prediosQueVejo(ator))
    .orderBy(unidade.ordem, unidade.nome, edificacao.ordem, edificacao.nome);
  return predios.map(({ dispensado, temAvcb, ...p }) => ({
    ...p,
    // Com o documento registrado, a dispensa não interessa a ninguém.
    avcb: (temAvcb
      ? "tem"
      : dispensado
        ? "dispensado"
        : "falta") as SituacaoDoAvcb,
    gerir: gereEm(ator, { unidadeId: p.unidadeId, edificacaoId: p.id }),
  }));
}

export type PredioSemAvcb = {
  /** Há processo em elaboração ou em análise, de qualquer tipo. */
  processoEmAndamento: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/**
 * Os prédios que a pessoa vê, ativos, sem AVCB nem CLCB em vigor e sem
 * dispensa. Para os Alertas e o Painel.
 */
export async function prediosSemAvcb(
  ator: Ator,
  lugar: { unidadeId?: string; edificacaoId?: string } = {},
  executor?: Transacao,
): Promise<PredioSemAvcb[]> {
  if (!temRegularizacao(ator)) return [];
  const ler = (tx: Transacao) =>
    tx
      .select({
        unidadeId: unidade.id,
        unidade: unidade.nome,
        edificacaoId: edificacao.id,
        edificacao: edificacao.nome,
        processoEmAndamento: sql<boolean>`exists (${tx
          .select({ um: sql`1` })
          .from(processo)
          .where(
            and(
              eq(processo.edificacaoId, edificacao.id),
              emAberto,
              isNull(processo.arquivadoEm),
            ),
          )})`,
      })
      .from(edificacao)
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          prediosQueVejo(ator),
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
          isNull(edificacao.avcbDispensadoEm),
          notExists(comAvcb(tx)),
          lugar.unidadeId ? eq(unidade.id, lugar.unidadeId) : undefined,
          lugar.edificacaoId
            ? eq(edificacao.id, lugar.edificacaoId)
            : undefined,
        ),
      )
      .orderBy(unidade.nome, edificacao.nome, edificacao.id);
  return executor ? ler(executor) : comContexto(contextoDe(ator), ler);
}

/** Como o prédio está quanto ao AVCB ou CLCB, com o prazo do documento. */
export type SituacaoDoPredio =
  | "sem_documento"
  | "vencido"
  | "breve"
  | "em_dia"
  | "sem_vencimento"
  | "dispensado";

export type PredioNaRegularizacao = {
  id: string;
  unidadeId: string;
  unidade: string;
  edificacao: string;
  situacao: SituacaoDoPredio;
  /** O AVCB ou CLCB em vigor que decidiu a situação. */
  documento: {
    tipo: TipoDeDocumento;
    numero: string | null;
    venceEm: Data | null;
  } | null;
};

/**
 * Uma linha por prédio em uso que a pessoa vê na regularização: a regra do
 * relatório "situação por prédio" e do bloco "Por prédio" do Início, em um
 * lugar só. Quem está "sem documento" é a regra do alerta (`prediosSemAvcb`).
 * Com AVCB e CLCB juntos vale o que vence mais tarde (sem vencimento ganha).
 * Dispensado não é irregular. `onde` aperta o corte (unidade, prédio, onde a
 * pessoa gera relatório); nunca alarga: `prediosQueVejo` entra sempre.
 */
export async function regularizacaoDosPredios(
  tx: Transacao,
  ator: Ator,
  onde: SQL | undefined,
  hoje: Data,
  /**
   * Com `arquivados`, o prédio e a unidade arquivados também vêm: é a ficha de
   * um prédio só, que abre arquivada para leitura. As listas não pedem.
   */
  { arquivados = false } = {},
): Promise<PredioNaRegularizacao[]> {
  if (!temRegularizacao(ator)) return [];
  const lidos = await semLacoAninhado(tx, () =>
    tx
      .select({
        id: edificacao.id,
        unidadeId: unidade.id,
        unidade: unidade.nome,
        edificacao: edificacao.nome,
        dispensado: sql<boolean>`${edificacao.avcbDispensadoEm} is not null`,
      })
      .from(edificacao)
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          prediosQueVejo(ator),
          onde,
          arquivados ? undefined : isNull(edificacao.arquivadoEm),
          arquivados ? undefined : isNull(unidade.arquivadoEm),
        ),
      )
      .orderBy(unidade.nome, unidade.id, edificacao.nome, edificacao.id),
  );
  if (lidos.length === 0) return [];
  const semDocumento = new Set(
    (await prediosSemAvcb(ator, {}, tx)).map((p) => p.edificacaoId),
  );
  // A ordem do banco põe primeiro o que vence mais tarde.
  const documentoDe = new Map<
    string,
    NonNullable<PredioNaRegularizacao["documento"]>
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
        inArray(
          documento.edificacaoId,
          lidos.map((p) => p.id),
        ),
        inArray(documento.tipo, [...DE_REGULARIDADE]),
        emVigor,
      ),
    )
    .orderBy(sql`${documento.venceEm} desc nulls first`, asc(documento.tipo))) {
    if (!documentoDe.has(d.predio)) {
      documentoDe.set(d.predio, {
        tipo: d.tipo as TipoDeDocumento,
        numero: d.numero,
        venceEm: d.venceEm,
      });
    }
  }
  return lidos.map(({ dispensado, ...p }) => {
    const d = semDocumento.has(p.id) ? undefined : documentoDe.get(p.id);
    const situacao: SituacaoDoPredio = d
      ? (situacaoDoDocumento(
          { ...d, substituido: false, arquivado: false },
          hoje,
        ) as SituacaoDoPredio)
      : dispensado && !semDocumento.has(p.id)
        ? "dispensado"
        : "sem_documento";
    return { ...p, situacao, documento: d ?? null };
  });
}

export type DocumentoQueVence = {
  id: string;
  tipo: TipoDeDocumento;
  numero: string | null;
  venceEm: Data;
  vencido: boolean;
  unidadeId: string;
  unidade: string;
  edificacaoId: string;
  edificacao: string;
};

/**
 * Os documentos em vigor vencidos ou já no prazo de aviso do tipo, dos prédios
 * que a pessoa vê e que não estão arquivados. Para os Alertas e o Painel.
 */
export async function documentosQueVencem(
  ator: Ator,
  lugar: { unidadeId?: string; edificacaoId?: string } = {},
  hoje: Data = hojeEmBrasilia(),
  executor?: Transacao,
): Promise<DocumentoQueVence[]> {
  if (!temRegularizacao(ator)) return [];
  const ler = async (tx: Transacao) => {
    const linhas = await tx
      .select({
        id: documento.id,
        tipo: documento.tipo,
        numero: documento.numero,
        venceEm: documento.venceEm,
        unidadeId: unidade.id,
        unidade: unidade.nome,
        edificacaoId: edificacao.id,
        edificacao: edificacao.nome,
      })
      .from(documento)
      .innerJoin(edificacao, eq(edificacao.id, documento.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          prediosQueVejo(ator),
          emVigor,
          jaAvisa(hoje),
          // De prédio arquivado não se cobra nada.
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
          lugar.unidadeId ? eq(unidade.id, lugar.unidadeId) : undefined,
          lugar.edificacaoId
            ? eq(edificacao.id, lugar.edificacaoId)
            : undefined,
        ),
      )
      .orderBy(documento.venceEm, documento.id);
    return linhas.flatMap((l) =>
      l.venceEm
        ? [
            {
              ...l,
              tipo: l.tipo as TipoDeDocumento,
              venceEm: l.venceEm,
              vencido: l.venceEm < hoje,
            },
          ]
        : [],
    );
  };
  return executor ? ler(executor) : comContexto(contextoDe(ator), ler);
}
