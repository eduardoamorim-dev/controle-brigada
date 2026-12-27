import "server-only";
import { and, eq, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Lugar, PessoaVista } from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { pessoasDaEmpresa } from "@/modulos/treinamentos/comum";
import { alcancaNoBanco, papelNaAta } from "./comum";
import { PAGINA_MAXIMA_DE_ATAS } from "./endereco";
import {
  ATAS_POR_PAGINA,
  assinou,
  cuidaDasAtas,
  jaAconteceu,
  PENDENTES_NA_LISTA,
  RETIFICACOES_POR_ATA,
  type SituacaoDaAta,
  veABrigadaNa,
  vejoAAta,
} from "./regras";
import {
  ata,
  ataAssinatura,
  ataDeliberacao,
  ataParticipante,
  ataVersao,
  SITUACOES_DA_ATA,
} from "./schema";

const paginaDe = (v: unknown) =>
  Math.min(Math.max(0, Math.trunc(Number(v) || 0)), PAGINA_MAXIMA_DE_ATAS);

const porNome = (a: { nome: string }, b: { nome: string }) =>
  a.nome.localeCompare(b.nome, "pt-BR");

async function nomesDosLugares(tx: Transacao) {
  const unidades = new Map(
    (await tx.select({ id: unidade.id, nome: unidade.nome }).from(unidade)).map(
      (u) => [u.id, u.nome],
    ),
  );
  const predios = new Map(
    (
      await tx
        .select({ id: edificacao.id, nome: edificacao.nome })
        .from(edificacao)
    ).map((e) => [e.id, e.nome]),
  );
  /** Null: a empresa inteira. */
  return ({ unidadeId, edificacaoId }: Lugar): string | null =>
    predios.get(edificacaoId ?? "") ?? unidades.get(unidadeId ?? "") ?? null;
}

/** Tem permissão em algum lugar: pode haver ata que ela vê sem estar nela. */
const temAlcance = (ator: Ator) =>
  pode(ator, "brigada.atas") || pode(ator, "brigada.ver");

/** A regra de `vejoAAta`, em SQL, com a ata em `a` e o papel em `eu`. */
const vejoNoBanco = (ator: Ator) => sql`(
      ${alcancaNoBanco(ator, "brigada.atas")}
      or (a.situacao <> 'rascunho' and (
        eu.participo or eu.respondo or ${alcancaNoBanco(ator, "brigada.ver")}
      ))
    )`;

/** O papel de quem pede em cada ata `a`, para `vejoNoBanco`. */
const euNaAta = (ator: Ator) => sql`
      cross join lateral (
        select exists (
            select 1 from ${ataParticipante} p
             where p.ata_id = a.id and p.membro_id = ${ator.membroId}
          ) as participo,
          exists (
            select 1 from ${ataDeliberacao} d
             where d.ata_id = a.id and d.responsavel_id = ${ator.membroId}
          ) as respondo
      ) eu`;

export type FiltrosDeAtas = {
  situacao?: string;
  /** Só as em que a pessoa está na lista. */
  meus?: boolean;
  pagina?: number;
};

/**
 * As atas que a pessoa vê: as que esperam a assinatura dela primeiro, depois a
 * reunião mais nova. O banco corta pelo alcance, conta e entrega só a página;
 * o título e as contagens, só das linhas dela. Sem o texto.
 */
export async function listarAtas(ator: Ator, filtros: FiltrosDeAtas = {}) {
  const desde = paginaDe(filtros?.pagina) * ATAS_POR_PAGINA;
  const situacao = SITUACOES_DA_ATA.find((s) => s === filtros?.situacao);
  return comContexto(contextoDe(ator), async (tx) => {
    const filtro = sql`${vejoNoBanco(ator)}
      and ${situacao ? sql`a.situacao = ${situacao}` : sql`true`}
      and ${filtros?.meus ? sql`eu.participo` : sql`true`}`;
    const de = sql`
      from ${ata} a
      ${euNaAta(ator)}
      cross join lateral (
        select eu.participo and a.situacao = 'publicada' and not exists (
            select 1 from ${ataAssinatura} s
             where s.ata_id = a.id and s.membro_id = ${ator.membroId}
               and s.versao_do_texto >= a.versao_do_texto
          ) as falta
      ) minha
      where ${filtro}`;
    const { rows } = await tx.execute(sql`
      select a.id, a.numero, a.data, a.situacao,
             a.unidade_id as "unidadeId", a.edificacao_id as "edificacaoId",
             eu.participo, minha.falta, count(*) over ()::int as total
      ${de}
      order by minha.falta desc, a.data desc, a.criado_em desc, a.id
      limit ${ATAS_POR_PAGINA} offset ${desde}`);
    const daPagina = rows as {
      id: string;
      numero: number | null;
      data: Data;
      situacao: SituacaoDaAta;
      unidadeId: string | null;
      edificacaoId: string | null;
      participo: boolean;
      falta: boolean;
      total: number;
    }[];
    // Página além do fim não traz linha de onde ler o total.
    const total =
      daPagina[0]?.total ??
      (desde === 0
        ? 0
        : (
            (await tx.execute(sql`select count(*)::int as total ${de}`))
              .rows[0] as { total: number }
          ).total);
    const ids = daPagina.map((a) => a.id);
    const titulos = new Map<string, string>();
    const contagem = new Map<string, { pessoas: number; assinaram: number }>();
    if (ids.length > 0) {
      for (const t of await tx
        .select({ id: ata.id, titulo: ata.titulo })
        .from(ata)
        .where(inArray(ata.id, ids))) {
        titulos.set(t.id, t.titulo);
      }
      const { rows: contadas } = await tx.execute(sql`
        select a.id,
               (select count(*)::int from ${ataParticipante} p
                 where p.ata_id = a.id) as pessoas,
               (select count(*)::int from ${ataAssinatura} s
                 where s.ata_id = a.id
                   and s.versao_do_texto = a.versao_do_texto) as assinaram
          from ${ata} a
         where ${inArray(sql`a.id`, ids)}`);
      for (const c of contadas as {
        id: string;
        pessoas: number;
        assinaram: number;
      }[]) {
        contagem.set(c.id, c);
      }
    }
    const lugar = await nomesDosLugares(tx);
    return {
      total,
      temMais: desde + daPagina.length < total,
      podeCriar: pode(ator, "brigada.atas"),
      /** Falso: só vê as atas em que está; o filtro "Mostrar" não serve. */
      vejoOutras: temAlcance(ator),
      itens: daPagina.map((a) => {
        const cuido = cuidaDasAtas(ator, a);
        return {
          id: a.id,
          numero: a.numero,
          data: a.data,
          titulo: titulos.get(a.id) ?? "",
          situacao: a.situacao,
          lugar: lugar(a),
          participo: a.participo,
          faltaMinhaAssinatura: a.falta,
          /** Null para quem não cuida, nos dois. */
          assinaturas: cuido ? (contagem.get(a.id)?.assinaram ?? 0) : null,
          participantes: cuido ? (contagem.get(a.id)?.pessoas ?? 0) : null,
        };
      }),
    };
  });
}

/**
 * Null: não existe, é de outra empresa ou a pessoa não a vê, sem diferença.
 */
export async function fichaDaAta(
  ator: Ator,
  id: string,
  hoje: Data = hojeEmBrasilia(),
) {
  if (!ehId(id)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [a] = await tx.select().from(ata).where(eq(ata.id, id));
    if (!a) return null;
    const eu = await papelNaAta(tx, ator, a.id);
    if (!vejoAAta(ator, a, eu)) return null;
    const cuido = cuidaDasAtas(ator, a);

    const lista = await tx
      .select({ membroId: ataParticipante.membroId })
      .from(ataParticipante)
      .where(eq(ataParticipante.ataId, a.id));
    // A última versão que cada um assinou. Quem não cuida só pede a própria.
    const ultimas = new Map(
      (
        await tx
          .select({
            membroId: ataAssinatura.membroId,
            versao: max(ataAssinatura.versaoDoTexto),
            em: max(ataAssinatura.assinadoEm),
          })
          .from(ataAssinatura)
          .where(
            and(
              eq(ataAssinatura.ataId, a.id),
              isNotNull(ataAssinatura.membroId),
              cuido ? undefined : eq(ataAssinatura.membroId, ator.membroId),
            ),
          )
          .groupBy(ataAssinatura.membroId)
      ).map((s) => [s.membroId as string, s]),
    );
    // De quem teve a conta apagada: fica o nome guardado na hora. Só quem
    // cuida vê quem assinou, e o nome só vai para quem vê a brigada no lugar
    // da ata: em vida, quem cuida sem isso recebia só a contagem.
    const veNomes = cuido && veABrigadaNa(ator, a);
    const semConta = cuido
      ? (
          await tx
            .select({
              nome: ataAssinatura.nome,
              versao: ataAssinatura.versaoDoTexto,
              em: ataAssinatura.assinadoEm,
            })
            .from(ataAssinatura)
            .where(
              and(
                eq(ataAssinatura.ataId, a.id),
                isNull(ataAssinatura.membroId),
              ),
            )
            .orderBy(ataAssinatura.nome, ataAssinatura.versaoDoTexto)
        ).map((s) => ({
          nome: s.nome,
          assinou: assinou(s.versao, a.versaoDoTexto) as "atual" | "anterior",
          assinouEm: s.em,
        }))
      : [];
    const pessoas = await pessoasDaEmpresa(tx, ator);
    // Nome só de quem a pessoa já vê; os outros entram na conta de `outros`.
    const participantes = lista
      .flatMap(({ membroId }) => {
        const p = pessoas.get(membroId);
        if (!p?.vejo) return [];
        const euMesmo = membroId === ator.membroId;
        const s = cuido || euMesmo ? ultimas.get(membroId) : undefined;
        return [
          {
            membroId,
            nome: p.nome,
            euMesmo,
            assinou: assinou(s?.versao, a.versaoDoTexto),
            assinouEm: s?.em ?? null,
          },
        ];
      })
      .sort(porNome);
    const minha = ultimas.get(ator.membroId);
    const minhaAssinatura = assinou(minha?.versao, a.versaoDoTexto);

    const deliberacoes = await tx
      .select()
      .from(ataDeliberacao)
      .where(eq(ataDeliberacao.ataId, a.id))
      .orderBy(ataDeliberacao.ordem, ataDeliberacao.id);
    const versoes = await tx
      .select({ versao: ataVersao.versao, em: ataVersao.criadoEm })
      .from(ataVersao)
      .where(eq(ataVersao.ataId, a.id))
      .orderBy(ataVersao.versao);

    const publicada = a.situacao === "publicada";
    const rascunho = a.situacao === "rascunho";
    return {
      id: a.id,
      versao: a.versao,
      numero: a.numero,
      data: a.data,
      situacao: a.situacao as SituacaoDaAta,
      unidadeId: a.unidadeId,
      edificacaoId: a.edificacaoId,
      lugar: (await nomesDosLugares(tx))(a),
      titulo: a.titulo,
      texto: a.texto,
      /** 0 no rascunho. A tela devolve esta ao assinar. */
      versaoDoTexto: a.versaoDoTexto,
      minhaAssinatura,
      assineiEm: minha?.em ?? null,
      participantes,
      /** Os que estão na lista e a pessoa não vê. */
      outros: lista.length - participantes.length,
      /** Quantos assinaram o texto de agora. Null para quem não cuida. */
      assinaturas: cuido
        ? [...ultimas.values()].filter(
            (s) => assinou(s.versao, a.versaoDoTexto) === "atual",
          ).length + semConta.filter((s) => s.assinou === "atual").length
        : null,
      /**
       * Quem assinou e não tem mais conta na empresa, com o nome da época.
       * Só para quem cuida e vê a brigada no lugar da ata; os outros que
       * cuidam têm essas assinaturas só na contagem de `assinaturas`. Já não
       * estão em `participantes`.
       */
      assinaturasSemConta: veNomes ? semConta : [],
      deliberacoes: deliberacoes.map((d) => {
        const p = pessoas.get(d.responsavelId ?? "");
        const meu = d.responsavelId === ator.membroId;
        const vejo = Boolean(p?.vejo) || meu;
        return {
          id: d.id,
          texto: d.texto,
          // Nulo para quem não vê a pessoa. Ao editar, a tela devolve a
          // deliberação com o `id` dela e sem responsável: fica quem era.
          responsavelId: vejo ? d.responsavelId : null,
          /** Há responsável, mas a pessoa não o vê. */
          responsavelOculto: !vejo && d.responsavelId !== null,
          responsavel: vejo ? (p?.nome ?? null) : null,
          prazo: d.prazo,
          situacao: d.situacao,
          possoConcluir: publicada && (cuido || meu),
        };
      }),
      versoes,
      pode: {
        editar: cuido && rascunho,
        excluir: cuido && rascunho,
        publicar:
          cuido && rascunho && lista.length > 0 && jaAconteceu(a.data, hoje),
        retificar:
          cuido && publicada && a.versaoDoTexto <= RETIFICACOES_POR_ATA,
        mudarParticipantes: cuido && publicada,
        cancelar: cuido && publicada,
        assinar: eu.participo && publicada && minhaAssinatura !== "atual",
        verAssinaturas: cuido,
      },
    };
  });
}

/** O título e o texto de uma versão publicada. Null como na ficha. */
export async function textoDaVersao(ator: Ator, id: string, versao: number) {
  if (!ehId(id) || !Number.isInteger(versao) || versao < 1) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [a] = await tx
      .select({
        id: ata.id,
        situacao: ata.situacao,
        unidadeId: ata.unidadeId,
        edificacaoId: ata.edificacaoId,
      })
      .from(ata)
      .where(eq(ata.id, id));
    if (!a || !vejoAAta(ator, a, await papelNaAta(tx, ator, a.id))) return null;
    const [v] = await tx
      .select({
        versao: ataVersao.versao,
        titulo: ataVersao.titulo,
        texto: ataVersao.texto,
        em: ataVersao.criadoEm,
      })
      .from(ataVersao)
      .where(and(eq(ataVersao.ataId, a.id), eq(ataVersao.versao, versao)));
    return v ?? null;
  });
}

/** Onde a pessoa pode criar ata e quem ela pode pôr. Null: em lugar nenhum. */
export async function opcoesDaAta(ator: Ator) {
  if (!pode(ator, "brigada.atas")) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const unidades = await tx
      .select()
      .from(unidade)
      .where(isNull(unidade.arquivadoEm))
      .orderBy(unidade.nome, unidade.id);
    const predios = await tx
      .select()
      .from(edificacao)
      .where(isNull(edificacao.arquivadoEm))
      .orderBy(edificacao.nome, edificacao.id);
    const pessoas = await pessoasDaEmpresa(tx, ator);
    return {
      empresaInteira: cuidaDasAtas(ator, {
        unidadeId: null,
        edificacaoId: null,
      }),
      unidades: unidades
        .filter((u) =>
          cuidaDasAtas(ator, { unidadeId: u.id, edificacaoId: null }),
        )
        .map((u) => ({ id: u.id, nome: u.nome })),
      edificacoes: predios
        .filter((p) =>
          cuidaDasAtas(ator, { unidadeId: p.unidadeId, edificacaoId: p.id }),
        )
        .map((p) => ({ id: p.id, nome: p.nome, unidadeId: p.unidadeId })),
      pessoas: [...pessoas.values()]
        .filter((p) => p.vejo && !p.suspensa)
        .map((p) => ({ id: p.id, nome: p.nome }))
        .sort(porNome),
    };
  });
}

/**
 * Para o menu, em toda página: há o que ver em atas? Quem tem permissão em
 * algum lugar nem vai ao banco; para os outros, só se está em alguma ata
 * publicada ou responde por algo nela, sem contar e sem ler nome de ninguém.
 */
export async function temAtasParaVer(ator: Ator): Promise<boolean> {
  if (temAlcance(ator)) return true;
  return comContexto(contextoDe(ator), async (tx) => {
    const { rows } = await tx.execute(sql`
      select exists (
          select 1 from ${ataParticipante} p
            join ${ata} a on a.id = p.ata_id
           where p.membro_id = ${ator.membroId} and a.situacao <> 'rascunho'
        ) or exists (
          select 1 from ${ataDeliberacao} d
            join ${ata} a on a.id = d.ata_id
           where d.responsavel_id = ${ator.membroId}
             and a.situacao <> 'rascunho'
        ) as tem`);
    return (rows[0] as { tem: boolean }).tem;
  });
}

/**
 * Para o menu e o Painel: as atas publicadas que esperam a assinatura da
 * pessoa. Uma consulta só, pelos índices do participante e da assinatura.
 *
 * A última assinatura vem numa subconsulta por ata, e não num "not exists"
 * junto das outras tabelas: assim o banco procura pela ata e pela pessoa.
 * Com a junção ele relia todas as assinaturas da pessoa a cada ata, e quem
 * tinha 3.000 atas assinadas esperava mais de um segundo em toda página.
 */
/** Separada da função para o teste de massa conferir o plano dela. */
export const pendentesDe = (membroId: string) => sql`
      select a.id, a.numero, a.titulo, a.data, count(*) over ()::int as total
        from ${ataParticipante} p
        join ${ata} a on a.id = p.ata_id
       where p.membro_id = ${membroId}
         and a.situacao = 'publicada'
         and coalesce((
           select max(s.versao_do_texto) from ${ataAssinatura} s
            where s.ata_id = a.id and s.membro_id = ${membroId}
         ), 0) < a.versao_do_texto
       order by a.data desc, a.numero desc
       limit ${PENDENTES_NA_LISTA}`;

export async function atasParaAssinar(ator: Ator) {
  return comContexto(contextoDe(ator), async (tx) => {
    const { rows } = await tx.execute(pendentesDe(ator.membroId));
    const linhas = rows as {
      id: string;
      numero: number;
      titulo: string;
      data: Data;
      total: number;
    }[];
    return {
      total: linhas[0]?.total ?? 0,
      pendentes: linhas.map(({ total: _, ...a }) => a),
    };
  });
}

/**
 * As atas de que UMA pessoa participa, para a ficha dela. Só as atas que quem
 * pede vê (a regra de `vejoAAta`, a mesma da lista), e só aceita pessoa já
 * conferida (`pessoaVista`): é o que a lista de participantes de
 * `fichaDaAta` mostra. Se ela assinou, só para quem cuida daquela ata e para a
 * própria pessoa, como lá; para os outros vem null, que não é "não assinou".
 * Sem o texto. A ata que não entra não é contada.
 */
export async function atasDaPessoa(
  tx: Transacao,
  ator: Ator,
  pessoa: PessoaVista,
  limite: number,
) {
  const de = sql`
      from ${ataParticipante} dela
      join ${ata} a on a.id = dela.ata_id
      ${euNaAta(ator)}
      where dela.membro_id = ${pessoa.id} and ${vejoNoBanco(ator)}`;
  const { rows } = await tx.execute(sql`
    select a.id, a.numero, a.data, a.titulo, a.situacao,
           a.versao_do_texto as "versaoDoTexto",
           a.unidade_id as "unidadeId", a.edificacao_id as "edificacaoId",
           (select max(s.versao_do_texto)::int from ${ataAssinatura} s
             where s.ata_id = a.id and s.membro_id = ${pessoa.id}) as ultima,
           count(*) over ()::int as total
    ${de}
    order by a.data desc, a.criado_em desc, a.id
    limit ${limite}`);
  const lidas = rows as {
    id: string;
    numero: number | null;
    data: Data;
    titulo: string;
    situacao: SituacaoDaAta;
    versaoDoTexto: number;
    unidadeId: string | null;
    edificacaoId: string | null;
    ultima: number | null;
    total: number;
  }[];
  return {
    total: lidas[0]?.total ?? 0,
    itens: lidas.map(({ total: _total, ultima, versaoDoTexto, ...a }) => ({
      ...a,
      /**
       * Null: quem pede não cuida desta ata, ou ela ainda é rascunho. Não é
       * para dizer "não assinou".
       */
      assinou:
        // Rascunho não se assina: não há o que dizer.
        a.situacao !== "rascunho" &&
        (pessoa.id === ator.membroId || cuidaDasAtas(ator, a))
          ? (assinou(ultima, versaoDoTexto) ?? ("nao" as const))
          : null,
    })),
  };
}
