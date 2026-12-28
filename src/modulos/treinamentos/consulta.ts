import "server-only";
import { and, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import {
  contem,
  type Lugar,
  type PessoaVista,
  vejoCargoEm,
} from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { cuidaEm, leEm, pessoasDaEmpresa } from "./comum";
import {
  PAGINA_MAXIMA_DE_TREINAMENTOS,
  SITUACOES_DO_TREINAMENTO,
} from "./endereco";
import {
  type Presenca,
  type SituacaoDoCertificado,
  situacaoDoCertificado,
  TREINAMENTOS_POR_PAGINA,
  venceEm,
} from "./regras";
import { participacao, tipoDeTreinamento, treinamento } from "./schema";

// As leituras. Toda pessoa vê os próprios treinamentos; o resto segue o lugar.

/** Há turmas além das próprias para esta pessoa ver. */
const vejoTurmasDeOutros = (ator: Ator) =>
  pode(ator, "brigada.treinamentos") || pode(ator, "brigada.ver");

async function nomesDosLugares(tx: Transacao) {
  const unidades = new Map(
    (await tx.select().from(unidade)).map((u) => [u.id, u.nome]),
  );
  const predios = new Map(
    (await tx.select().from(edificacao)).map((e) => [e.id, e.nome]),
  );
  /** Null: a empresa inteira. */
  return ({ unidadeId, edificacaoId }: Lugar): string | null =>
    predios.get(edificacaoId ?? "") ?? unidades.get(unidadeId ?? "") ?? null;
}

/**
 * Quem cuida dos tipos (a empresa inteira) recebe todos, para arquivar e
 * reativar. Os outros, os tipos das turmas que veem, arquivados ou não, e quem
 * vê turmas de outros recebe também os ativos.
 */
export function tiposDeTreinamento(ator: Ator) {
  const cuidoDosTipos = pode(ator, "brigada.treinamentos", {});
  const vejoOutros = vejoTurmasDeOutros(ator);
  return comContexto(contextoDe(ator), async (tx) =>
    (
      await tx
        .select()
        .from(tipoDeTreinamento)
        .where(
          cuidoDosTipos
            ? undefined
            : or(
                vejoOutros ? isNull(tipoDeTreinamento.arquivadoEm) : undefined,
                inArray(
                  tipoDeTreinamento.id,
                  tx
                    .select({ id: treinamento.tipoId })
                    .from(treinamento)
                    .where(turmasQueLeio(tx, ator)),
                ),
              ),
        )
        .orderBy(tipoDeTreinamento.nome, tipoDeTreinamento.id)
    ).map((t) => ({
      id: t.id,
      nome: t.nome,
      validadeMeses: t.validadeMeses,
      versao: t.versao,
      arquivado: t.arquivadoEm !== null,
    })),
  );
}

/** A pessoa está na lista ou é a instrutora. */
const minhaTurma = (tx: Transacao, ator: Ator) =>
  or(
    eq(treinamento.instrutorId, ator.membroId),
    inArray(
      treinamento.id,
      tx
        .select({ id: participacao.treinamentoId })
        .from(participacao)
        .where(eq(participacao.membroId, ator.membroId)),
    ),
  );

/**
 * O mesmo corte de `leEm`, no banco, para paginar lá. Undefined: tudo, por ter
 * a permissão na empresa inteira.
 */
function turmasQueLeio(tx: Transacao, ator: Ator) {
  const lugares = pelosLugares(ator);
  if (lugares === "todas") return undefined;
  return or(minhaTurma(tx, ator), ...lugares);
}

/**
 * Só a parte do lugar de `leEm`: as turmas que a pessoa lê por ter brigada.ver
 * ou brigada.treinamentos onde elas ficam. "todas": tem uma das duas na
 * empresa inteira.
 */
function pelosLugares(ator: Ator) {
  const concessoes = [
    ...concessoesPara(ator, "brigada.ver"),
    ...concessoesPara(ator, "brigada.treinamentos"),
  ];
  if (concessoes.some((c) => !c.unidadeId)) return "todas" as const;
  return concessoes.map((c) =>
    and(
      eq(treinamento.unidadeId, c.unidadeId as string),
      c.edificacaoId ? eq(treinamento.edificacaoId, c.edificacaoId) : undefined,
    ),
  );
}

/**
 * As turmas em que UMA pessoa está na lista, para a ficha dela. Só as turmas
 * em que quem pede vê a linha dela na lista de presença, que é a regra de
 * `fichaDoTreinamento` (`vistos`): cuida da turma ou a lê pelo lugar, ou a
 * conduz enquanto está aberta; a própria pessoa vê todas as dela. Só aceita
 * pessoa já conferida (`pessoaVista`). A turma que não entra não é contada.
 */
export async function turmasDaPessoa(
  tx: Transacao,
  ator: Ator,
  pessoa: PessoaVista,
  limite: number,
) {
  const lugares = pelosLugares(ator);
  const vejoALinha =
    pessoa.id === ator.membroId || lugares === "todas"
      ? undefined
      : or(
          ...lugares,
          and(
            eq(treinamento.instrutorId, ator.membroId),
            eq(treinamento.situacao, "aberto"),
          ),
        );
  const filtro = and(eq(participacao.membroId, pessoa.id), vejoALinha);
  const [{ total }] = await tx
    .select({ total: count() })
    .from(participacao)
    .innerJoin(treinamento, eq(treinamento.id, participacao.treinamentoId))
    .where(filtro);
  const itens = await tx
    .select({
      id: treinamento.id,
      tipo: tipoDeTreinamento.nome,
      data: treinamento.data,
      situacao: treinamento.situacao,
      unidadeId: treinamento.unidadeId,
      edificacaoId: treinamento.edificacaoId,
      presenca: participacao.presenca,
    })
    .from(participacao)
    .innerJoin(treinamento, eq(treinamento.id, participacao.treinamentoId))
    .innerJoin(tipoDeTreinamento, eq(tipoDeTreinamento.id, treinamento.tipoId))
    .where(filtro)
    .orderBy(desc(treinamento.data), treinamento.id)
    .limit(limite);
  return {
    total,
    itens: itens.map((t) => ({
      ...t,
      presenca: t.presenca as Presenca | null,
    })),
  };
}

export async function listarTreinamentos(
  ator: Ator,
  filtros: {
    tipoId?: string;
    situacao?: string;
    /** Só os em que a pessoa está na lista ou é instrutora. */
    meus?: boolean;
    pagina?: number;
  } = {},
) {
  const situacao = SITUACOES_DO_TREINAMENTO.find((s) => s === filtros.situacao);
  const pagina = Math.min(
    Math.max(0, Math.trunc(filtros.pagina ?? 0) || 0),
    PAGINA_MAXIMA_DE_TREINAMENTOS,
  );
  const hoje = hojeEmBrasilia();
  return comContexto(contextoDe(ator), async (tx) => {
    // Conta e pagina no banco, e só lê a página: turma não se apaga.
    const visiveis = and(
      ehId(filtros.tipoId) ? eq(treinamento.tipoId, filtros.tipoId) : undefined,
      situacao ? eq(treinamento.situacao, situacao) : undefined,
      filtros.meus ? minhaTurma(tx, ator) : turmasQueLeio(tx, ator),
    );
    const total = await tx.$count(treinamento, visiveis);
    const daPagina = await tx
      .select({
        id: treinamento.id,
        tipoId: treinamento.tipoId,
        data: treinamento.data,
        cargaHoraria: treinamento.cargaHoraria,
        situacao: treinamento.situacao,
        unidadeId: treinamento.unidadeId,
        edificacaoId: treinamento.edificacaoId,
      })
      .from(treinamento)
      .where(visiveis)
      .orderBy(desc(treinamento.data), treinamento.id)
      .limit(TREINAMENTOS_POR_PAGINA)
      .offset(pagina * TREINAMENTOS_POR_PAGINA);
    const minhas = new Map(
      daPagina.length === 0
        ? []
        : (
            await tx
              .select({
                id: participacao.treinamentoId,
                presenca: participacao.presenca,
              })
              .from(participacao)
              .where(
                and(
                  eq(participacao.membroId, ator.membroId),
                  inArray(
                    participacao.treinamentoId,
                    daPagina.map((t) => t.id),
                  ),
                ),
              )
          ).map((p) => [p.id, p.presenca]),
    );
    const contagens = new Map(
      daPagina.length === 0
        ? []
        : (
            await tx
              .select({
                id: participacao.treinamentoId,
                total: count(),
                presentes: sql<number>`count(*) filter (where ${participacao.presenca} = 'presente')::int`,
              })
              .from(participacao)
              .where(
                inArray(
                  participacao.treinamentoId,
                  daPagina.map((t) => t.id),
                ),
              )
              .groupBy(participacao.treinamentoId)
          ).map((c) => [c.id, c]),
    );
    const tipos = new Map(
      (await tx.select().from(tipoDeTreinamento)).map((t) => [t.id, t.nome]),
    );
    const lugar = await nomesDosLugares(tx);
    return {
      total,
      temMais: (pagina + 1) * TREINAMENTOS_POR_PAGINA < total,
      /** Falso: só as próprias turmas, e o filtro "Mostrar" não serve. */
      vejoOutros: vejoTurmasDeOutros(ator),
      itens: daPagina.map((t) => {
        const c = contagens.get(t.id);
        // Quem só participa não fica sabendo quantos são os outros.
        const contar = cuidaEm(ator, t) || leEm(ator, t);
        return {
          id: t.id,
          tipo: tipos.get(t.tipoId) ?? "",
          data: t.data,
          cargaHoraria: t.cargaHoraria,
          situacao: t.situacao,
          lugar: lugar(t),
          participantes: contar ? (c?.total ?? 0) : null,
          presentes: contar ? (c?.presentes ?? 0) : null,
          participo: minhas.has(t.id),
          minhaPresenca: minhas.get(t.id) ?? null,
          /** A mesma conta de `pode.confirmar` na ficha. */
          podeConfirmar:
            t.situacao === "aberto" &&
            t.data <= hoje &&
            minhas.get(t.id) === null,
        };
      }),
    };
  });
}

/** Null: não existe, ou a pessoa não o enxerga. */
export async function fichaDoTreinamento(ator: Ator, id: string) {
  if (!ehId(id)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [t] = await tx
      .select()
      .from(treinamento)
      .where(eq(treinamento.id, id));
    if (!t) return null;
    const lista = await tx
      .select()
      .from(participacao)
      .where(eq(participacao.treinamentoId, t.id));
    const minha = lista.find((p) => p.membroId === ator.membroId);
    const instrutor = t.instrutorId === ator.membroId;
    const cuido = cuidaEm(ator, t);
    const leio = leEm(ator, t);
    if (!cuido && !leio && !instrutor && !minha) return null;

    const pessoas = await pessoasDaEmpresa(tx, ator);
    const vistos = lista.filter(
      (p) =>
        cuido ||
        // Quem só conduz vê a lista enquanto conduz.
        (instrutor && t.situacao === "aberto") ||
        p.membroId === ator.membroId ||
        (leio && pessoas.get(p.membroId)?.vejo),
    );
    const [tipo] = await tx
      .select({ nome: tipoDeTreinamento.nome })
      .from(tipoDeTreinamento)
      .where(eq(tipoDeTreinamento.id, t.tipoId));
    const aconteceu = t.data <= hojeEmBrasilia();
    const aberto = t.situacao === "aberto";
    return {
      id: t.id,
      versao: t.versao,
      tipoId: t.tipoId,
      tipo: tipo.nome,
      data: t.data,
      cargaHoraria: t.cargaHoraria,
      situacao: t.situacao,
      unidadeId: t.unidadeId,
      edificacaoId: t.edificacaoId,
      lugar: (await nomesDosLugares(tx))(t),
      instrutorId: t.instrutorId,
      instrutor:
        t.instrutorNome ?? pessoas.get(t.instrutorId ?? "")?.nome ?? null,
      validadeMeses: t.validadeMeses,
      venceEm: venceEm(t),
      participantes: vistos
        .map((p) => ({
          membroId: p.membroId,
          nome: pessoas.get(p.membroId)?.nome ?? "",
          presenca: p.presenca as Presenca | null,
          /** "propria": a pessoa confirmou. "conducao": quem conduz marcou. */
          marcadaPor:
            p.presenca === null
              ? null
              : p.marcadaPor === pessoas.get(p.membroId)?.usuarioId
                ? ("propria" as const)
                : ("conducao" as const),
          euMesmo: p.membroId === ator.membroId,
        }))
        .sort(
          (a, b) =>
            a.nome.localeCompare(b.nome, "pt-BR") ||
            a.membroId.localeCompare(b.membroId),
        ),
      /** Os da lista que a pessoa não vê. Zero para quem só participa. */
      outros: leio ? lista.length - vistos.length : 0,
      pode: {
        editar: cuido && aberto,
        mudarParticipantes: cuido && t.situacao !== "cancelado",
        marcar:
          aconteceu &&
          t.situacao !== "cancelado" &&
          (cuido || (instrutor && aberto)),
        confirmar: aconteceu && aberto && minha?.presenca === null,
        fechar: cuido && aberto && aconteceu,
        cancelar: cuido && t.situacao !== "cancelado",
      },
    };
  });
}

export type Certificado = {
  membroId: string;
  tipoId: string;
  tipo: string;
  tipoArquivado: boolean;
  /** Null quando a pessoa não pode abrir aquele treinamento. */
  treinamentoId: string | null;
  data: Data;
  venceEm: Data | null;
  situacao: SituacaoDoCertificado;
};

/**
 * A participação mais recente de cada pessoa em cada tipo. Traz a empresa
 * inteira: quem chama corta pelo que a pessoa vê (o relatório em CSV também).
 */
export async function certificados(
  tx: Transacao,
  ator: Ator,
  hoje: Data,
  /** Só os desta pessoa (a ficha dela). */
  soMembroId?: string,
): Promise<Certificado[]> {
  // Sem o laço aninhado: com a estatística velha, 50 mil participações
  // levavam mais de 3 s.
  const linhas = await semLacoAninhado(tx, () =>
    tx
      .selectDistinctOn([participacao.membroId, treinamento.tipoId], {
        membroId: participacao.membroId,
        tipoId: treinamento.tipoId,
        tipo: tipoDeTreinamento.nome,
        arquivadoEm: tipoDeTreinamento.arquivadoEm,
        treinamentoId: treinamento.id,
        data: treinamento.data,
        validadeMeses: treinamento.validadeMeses,
        unidadeId: treinamento.unidadeId,
        edificacaoId: treinamento.edificacaoId,
      })
      .from(participacao)
      .innerJoin(treinamento, eq(treinamento.id, participacao.treinamentoId))
      .innerJoin(
        tipoDeTreinamento,
        eq(tipoDeTreinamento.id, treinamento.tipoId),
      )
      .where(
        and(
          eq(participacao.presenca, "presente"),
          eq(treinamento.situacao, "fechado"),
          soMembroId ? eq(participacao.membroId, soMembroId) : undefined,
        ),
      )
      // Entre dois do mesmo dia, o que dura mais (sem validade antes de todos).
      .orderBy(
        participacao.membroId,
        treinamento.tipoId,
        desc(treinamento.data),
        sql`${treinamento.validadeMeses} desc nulls first`,
      ),
  );
  return linhas.map((linha) => {
    const { arquivadoEm, validadeMeses, unidadeId, edificacaoId, ...l } = linha;
    const vence = venceEm({ data: l.data, validadeMeses });
    const abre =
      l.membroId === ator.membroId || leEm(ator, { unidadeId, edificacaoId });
    return {
      ...l,
      treinamentoId: abre ? l.treinamentoId : null,
      tipoArquivado: arquivadoEm !== null,
      venceEm: vence,
      situacao: situacaoDoCertificado(vence, hoje),
    };
  });
}

const porNome = (a: { nome: string }, b: { nome: string }) =>
  a.nome.localeCompare(b.nome, "pt-BR");

/** Cada pessoa que se vê, com a validade em cada tipo que ela fez. */
export async function situacaoDasPessoas(
  ator: Ator,
  hoje: Data = hojeEmBrasilia(),
) {
  return comContexto(contextoDe(ator), async (tx) => {
    const pessoas = await pessoasDaEmpresa(tx, ator);
    const de = new Map<string, Certificado[]>();
    for (const c of await certificados(tx, ator, hoje)) {
      const dela = de.get(c.membroId);
      if (dela) dela.push(c);
      else de.set(c.membroId, [c]);
    }
    return [...pessoas.values()]
      .filter((p) => p.vejo)
      .map((p) => ({
        membroId: p.id,
        nome: p.nome,
        suspensa: p.suspensa,
        euMesmo: p.id === ator.membroId,
        certificados: (de.get(p.id) ?? []).sort((a, b) =>
          a.tipo.localeCompare(b.tipo, "pt-BR"),
        ),
      }))
      .sort(porNome);
  });
}

/**
 * O que venceu ou vence em 30 dias: o próprio, e o de quem a pessoa acompanha
 * por cuidar dos treinamentos. É a fonte dos alertas de treinamento.
 */
export async function oQueVence(
  ator: Ator,
  lugar: { unidadeId?: string; edificacaoId?: string } = {},
  hoje: Data = hojeEmBrasilia(),
  executor?: Transacao,
) {
  const ler = async (tx: Transacao) => {
    const pessoas = await pessoasDaEmpresa(tx, ator);
    const unidadeId = ehId(lugar.unidadeId) ? lugar.unidadeId : undefined;
    const predio = ehId(lugar.edificacaoId) ? lugar.edificacaoId : undefined;
    let alvo: Lugar | null = null;
    if (predio) {
      // A unidade do prédio é lida: só com ela se sabe o que vale nele.
      const [p] = await tx
        .select({ unidadeId: edificacao.unidadeId })
        .from(edificacao)
        .where(eq(edificacao.id, predio));
      if (!p || (unidadeId && unidadeId !== p.unidadeId)) return [];
      alvo = { unidadeId: p.unidadeId, edificacaoId: predio };
    } else if (unidadeId) {
      alvo = { unidadeId, edificacaoId: null };
    }
    // A pessoa é do lugar se tem um cargo que vale nele, ou dentro dele.
    const doLugar = (lugares: Lugar[]) =>
      !alvo || lugares.some((l) => contem(l, alvo) || contem(alvo, l));
    return (await certificados(tx, ator, hoje))
      .flatMap((c) => {
        const p = pessoas.get(c.membroId);
        const { situacao } = c;
        if (!p?.acompanho || !p.vejo || p.suspensa || c.tipoArquivado)
          return [];
        // O filtro só olha os cargos que quem pede enxerga. Com todos, pedir um
        // lugar alheio diria que a pessoa tem cargo lá.
        const lugares =
          c.membroId === ator.membroId
            ? p.lugares
            : p.lugares.filter((l) => vejoCargoEm(ator, l));
        if (situacao === "em_dia" || !doLugar(lugares)) return [];
        return [{ ...c, situacao, nome: p.nome }];
      })
      .sort(
        (a, b) =>
          (a.venceEm ?? "").localeCompare(b.venceEm ?? "") ||
          porNome(a, b) ||
          a.tipo.localeCompare(b.tipo, "pt-BR"),
      );
  };
  return executor ? ler(executor) : comContexto(contextoDe(ator), ler);
}

/** Os lugares abertos em que a pessoa cuida dos treinamentos. */
async function lugaresQueCuido(tx: Transacao, ator: Ator) {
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
  return {
    unidades: unidades
      .filter((u) => cuidaEm(ator, { unidadeId: u.id, edificacaoId: null }))
      .map((u) => ({ id: u.id, nome: u.nome })),
    edificacoes: predios
      // Prédio aberto em unidade arquivada não é lugar para turma nova.
      .filter((p) => unidades.some((u) => u.id === p.unidadeId))
      .filter((p) =>
        cuidaEm(ator, { unidadeId: p.unidadeId, edificacaoId: p.id }),
      )
      .map((p) => ({ id: p.id, nome: p.nome, unidadeId: p.unidadeId })),
  };
}

/**
 * Só os lugares, para o filtro de Vencimentos, sem ler pessoa nenhuma. Null:
 * a pessoa não cuida de treinamentos.
 */
export async function lugaresDoTreinamento(ator: Ator) {
  if (!pode(ator, "brigada.treinamentos")) return null;
  return comContexto(contextoDe(ator), (tx) => lugaresQueCuido(tx, ator));
}

/** O que o formulário oferece a quem cuida de treinamentos em algum lugar. */
export async function opcoesDoTreinamento(ator: Ator) {
  if (!pode(ator, "brigada.treinamentos")) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const lugares = await lugaresQueCuido(tx, ator);
    const pessoas = await pessoasDaEmpresa(tx, ator);
    return {
      tipos: await tx
        .select({ id: tipoDeTreinamento.id, nome: tipoDeTreinamento.nome })
        .from(tipoDeTreinamento)
        .where(isNull(tipoDeTreinamento.arquivadoEm))
        .orderBy(tipoDeTreinamento.nome),
      empresaInteira: cuidaEm(ator, { unidadeId: null, edificacaoId: null }),
      editarTipos: pode(ator, "brigada.treinamentos", {}),
      ...lugares,
      pessoas: [...pessoas.values()]
        .filter((p) => p.vejo && !p.suspensa)
        .map((p) => ({ id: p.id, nome: p.nome }))
        .sort(porNome),
    };
  });
}

/**
 * Para o menu, em toda página: há o que ver em treinamentos? Quem tem
 * permissão em algum lugar nem vai ao banco; para os outros, só se está em
 * alguma lista ou é instrutor, sem contar e sem ler nome de ninguém.
 */
export async function temTreinamentosParaVer(ator: Ator): Promise<boolean> {
  if (pode(ator, "brigada.treinamentos") || pode(ator, "brigada.ver")) {
    return true;
  }
  return comContexto(contextoDe(ator), async (tx) => {
    const { rows } = await tx.execute(sql`
      select exists (
          select 1 from ${participacao}
           where ${participacao.membroId} = ${ator.membroId}
        ) or exists (
          select 1 from ${treinamento}
           where ${treinamento.instrutorId} = ${ator.membroId}
        ) as tem`);
    return (rows[0] as { tem: boolean }).tem;
  });
}
