import "server-only";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  max,
  or,
  sql,
} from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Lugar, PessoaVista } from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { pessoasDaEmpresa } from "@/modulos/treinamentos/comum";
import { lugaresDosCargos } from "./comum";
import { PAGINA_MAXIMA_DO_MURAL } from "./endereco";
import {
  AVISOS_POR_PAGINA,
  cuidaDoMural,
  estaNoMuralDe,
  PENDENTES_NA_LISTA,
  situacaoDoAviso,
  veQuemLeu,
} from "./regras";
import { aviso, leituraDeAviso } from "./schema";

type Linha = typeof aviso.$inferSelect;

const paginaDe = (v: unknown) =>
  Math.min(Math.max(0, Math.trunc(Number(v) || 0)), PAGINA_MAXIMA_DO_MURAL);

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

/** Os vigentes hoje que a pessoa vê: importantes primeiro, o mais novo antes. */
async function vigentes(
  tx: Transacao,
  ator: Pick<Ator, "membroId">,
  hoje: Data,
) {
  const linhas = await tx
    .select({
      id: aviso.id,
      titulo: aviso.titulo,
      prioridade: aviso.prioridade,
      valeDe: aviso.valeDe,
      valeAte: aviso.valeAte,
      unidadeId: aviso.unidadeId,
      edificacaoId: aviso.edificacaoId,
      versao: aviso.versao,
      versaoDoTexto: aviso.versaoDoTexto,
    })
    .from(aviso)
    .where(
      and(
        isNull(aviso.arquivadoEm),
        lte(aviso.valeDe, hoje),
        or(isNull(aviso.valeAte), gte(aviso.valeAte, hoje)),
      ),
    )
    .orderBy(
      // "importante" vem antes de "normal" no alfabeto.
      aviso.prioridade,
      desc(aviso.valeDe),
      desc(aviso.criadoEm),
      aviso.id,
    );
  const cargos = await lugaresDosCargos(tx, ator);
  return linhas.filter((a) => estaNoMuralDe(cargos, a));
}

/** A última versão que a pessoa leu de cada aviso, e quando. */
async function minhasLeituras(tx: Transacao, ator: Pick<Ator, "membroId">) {
  // Agrupado no banco: cada edição relida é uma linha a mais, e o menu pergunta
  // isto em toda página.
  const ultimas = new Map(
    (
      await tx
        .select({
          avisoId: leituraDeAviso.avisoId,
          versao: max(leituraDeAviso.versao),
          lidoEm: max(leituraDeAviso.lidoEm),
        })
        .from(leituraDeAviso)
        .where(eq(leituraDeAviso.membroId, ator.membroId))
        .groupBy(leituraDeAviso.avisoId)
    ).map((l) => [
      l.avisoId,
      { versao: l.versao as number, lidoEm: l.lidoEm as Date },
    ]),
  );
  /** Null: não leu o que está escrito agora. */
  return {
    lidoEm: (a: { id: string; versaoDoTexto: number }) => {
      const l = ultimas.get(a.id);
      return l && l.versao >= a.versaoDoTexto ? l.lidoEm : null;
    },
    leuAntes: (a: { id: string; versaoDoTexto: number }) => {
      const l = ultimas.get(a.id);
      return l !== undefined && l.versao < a.versaoDoTexto;
    },
  };
}

/** O texto só das linhas que vão para a tela. */
async function textosDe(tx: Transacao, ids: string[]) {
  return new Map(
    ids.length === 0
      ? []
      : (
          await tx
            .select({ id: aviso.id, texto: aviso.texto })
            .from(aviso)
            .where(inArray(aviso.id, ids))
        ).map((a) => [a.id, a.texto]),
  );
}

const resumo = (
  a: Pick<
    Linha,
    | "id"
    | "titulo"
    | "prioridade"
    | "valeDe"
    | "valeAte"
    | "unidadeId"
    | "edificacaoId"
    | "versao"
  >,
  texto: string,
  lugar: (l: Lugar) => string | null,
) => ({
  id: a.id,
  titulo: a.titulo,
  texto,
  prioridade: a.prioridade,
  valeDe: a.valeDe,
  valeAte: a.valeAte,
  lugar: lugar(a),
  /** A tela devolve esta ao marcar como lido. */
  versao: a.versao,
});

/** O mural de quem lê. */
export async function mural(
  ator: Ator,
  pagina = 0,
  hoje: Data = hojeEmBrasilia(),
) {
  const desde = paginaDe(pagina) * AVISOS_POR_PAGINA;
  return comContexto(contextoDe(ator), async (tx) => {
    const lidos = await minhasLeituras(tx, ator);
    // Os não lidos primeiro, ANTES de cortar a página: ordenando depois, um
    // aviso antigo por ler ficaria escondido na segunda. Dentro de cada
    // metade vale a ordem de `vigentes` (o `sort` não a desfaz).
    const todos = (await vigentes(tx, ator, hoje)).sort(
      (a, b) => Number(!!lidos.lidoEm(a)) - Number(!!lidos.lidoEm(b)),
    );
    const lugar = await nomesDosLugares(tx);
    const daPagina = todos.slice(desde, desde + AVISOS_POR_PAGINA);
    const textos = await textosDe(
      tx,
      daPagina.map((a) => a.id),
    );
    return {
      total: todos.length,
      temMais: desde + AVISOS_POR_PAGINA < todos.length,
      podePublicar: pode(ator, "brigada.mural"),
      itens: daPagina.map((a) => ({
        ...resumo(a, textos.get(a.id) ?? "", lugar),
        lidoEm: lidos.lidoEm(a),
        mudouDepoisDeLido: lidos.leuAntes(a),
      })),
    };
  });
}

/**
 * Só o número do que falta ler, dentro da transação de quem chama: o contador
 * do menu novo, que junta este aos de rondas e de não-conformidades. A conta é
 * a de `avisosNaoLidos`.
 */
export async function contarNaoLidos(
  tx: Transacao,
  ator: Ator,
  hoje: Data = hojeEmBrasilia(),
): Promise<number> {
  const lidos = await minhasLeituras(tx, ator);
  return (await vigentes(tx, ator, hoje)).filter((a) => !lidos.lidoEm(a))
    .length;
}

/** Para o Painel e o menu: o que falta ler. */
export async function avisosNaoLidos(
  ator: Ator,
  hoje: Data = hojeEmBrasilia(),
) {
  return comContexto(contextoDe(ator), async (tx) => {
    const lidos = await minhasLeituras(tx, ator);
    const faltam = (await vigentes(tx, ator, hoje)).filter(
      (a) => !lidos.lidoEm(a),
    );
    const importantes = faltam.filter((a) => a.prioridade === "importante");
    return {
      total: faltam.length,
      importantes: importantes.length,
      pendentes: importantes.slice(0, PENDENTES_NA_LISTA).map((a) => ({
        id: a.id,
        titulo: a.titulo,
        valeDe: a.valeDe,
      })),
    };
  });
}

/**
 * O mesmo corte de `cuidaDoMural`, no banco, para contar e paginar lá.
 * Undefined: todos, por cuidar da empresa inteira. Quem não cuida de lugar
 * nenhum não vê nenhum.
 */
function queCuido(ator: Ator) {
  const concessoes = concessoesPara(ator, "brigada.mural");
  if (concessoes.some((c) => !c.unidadeId)) return undefined;
  if (concessoes.length === 0) return sql`false`;
  return or(
    ...concessoes.map((c) =>
      and(
        eq(aviso.unidadeId, c.unidadeId as string),
        c.edificacaoId ? eq(aviso.edificacaoId, c.edificacaoId) : undefined,
      ),
    ),
  );
}

/** Para quem publica: todos os que a pessoa cuida, com quantos leram. */
export async function avisosQueCuido(
  ator: Ator,
  pagina = 0,
  hoje: Data = hojeEmBrasilia(),
) {
  if (!pode(ator, "brigada.mural")) return null;
  const desde = paginaDe(pagina) * AVISOS_POR_PAGINA;
  return comContexto(contextoDe(ator), async (tx) => {
    // O corte e a página no banco: com 20.000 avisos, trazer todos para
    // cortar aqui levava 170 ms.
    const meus = queCuido(ator);
    const total = await tx.$count(aviso, meus);
    const daPagina = await tx
      .select({
        id: aviso.id,
        titulo: aviso.titulo,
        prioridade: aviso.prioridade,
        valeDe: aviso.valeDe,
        valeAte: aviso.valeAte,
        unidadeId: aviso.unidadeId,
        edificacaoId: aviso.edificacaoId,
        versao: aviso.versao,
        arquivadoEm: aviso.arquivadoEm,
      })
      .from(aviso)
      .where(meus)
      .orderBy(desc(aviso.criadoEm), aviso.id)
      .limit(AVISOS_POR_PAGINA)
      .offset(desde);
    const ids = daPagina.map((a) => a.id);
    // Por pessoa e por aviso: vale a última versão que ela leu.
    const porAviso = new Map<string, { atuais: number; antigas: number }>();
    if (ids.length > 0) {
      const { rows } = await tx.execute(sql`
        select u.aviso_id as id,
               count(*) filter (where u.versao >= a.versao_do_texto)::int as atuais,
               count(*) filter (where u.versao < a.versao_do_texto)::int as antigas
          from (
            select ${leituraDeAviso.avisoId} as aviso_id, max(${leituraDeAviso.versao}) as versao
              from ${leituraDeAviso}
             where ${inArray(leituraDeAviso.avisoId, ids)}
             group by ${leituraDeAviso.avisoId}, ${leituraDeAviso.membroId}
          ) u
          join ${aviso} a on a.id = u.aviso_id
         group by u.aviso_id`);
      for (const l of rows as {
        id: string;
        atuais: number;
        antigas: number;
      }[]) {
        porAviso.set(l.id, l);
      }
    }
    const textos = await textosDe(tx, ids);
    const lugar = await nomesDosLugares(tx);
    return {
      total,
      temMais: desde + daPagina.length < total,
      itens: daPagina.map((a) => ({
        ...resumo(a, textos.get(a.id) ?? "", lugar),
        situacao: situacaoDoAviso(
          { ...a, arquivado: a.arquivadoEm !== null },
          hoje,
        ),
        leituras: porAviso.get(a.id)?.atuais ?? 0,
        leiturasAntesDaEdicao: porAviso.get(a.id)?.antigas ?? 0,
      })),
    };
  });
}

/**
 * Null: não existe, ou a pessoa não o alcança. Quem só lê vê o vigente; quem
 * cuida vê em qualquer situação, com as leituras.
 */
export async function fichaDoAviso(
  ator: Ator,
  id: string,
  hoje: Data = hojeEmBrasilia(),
) {
  if (!ehId(id)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [a] = await tx.select().from(aviso).where(eq(aviso.id, id));
    if (!a) return null;
    const cuido = cuidaDoMural(ator, a);
    const situacao = situacaoDoAviso(
      { ...a, arquivado: a.arquivadoEm !== null },
      hoje,
    );
    const leio =
      situacao === "vigente" &&
      estaNoMuralDe(await lugaresDosCargos(tx, ator), a);
    if (!cuido && !leio) return null;

    // A última leitura de cada pessoa, separada pelo que ela chegou a ver. Quem
    // não cuida só pede a própria.
    const ultimas = new Map(
      (
        await tx
          .selectDistinctOn([leituraDeAviso.membroId])
          .from(leituraDeAviso)
          .where(
            and(
              eq(leituraDeAviso.avisoId, a.id),
              cuido ? undefined : eq(leituraDeAviso.membroId, ator.membroId),
            ),
          )
          .orderBy(leituraDeAviso.membroId, desc(leituraDeAviso.versao))
      ).map((l) => [l.membroId, l]),
    );
    const emOrdem = [...ultimas].sort(
      (x, y) =>
        x[1].lidoEm.getTime() - y[1].lidoEm.getTime() ||
        x[0].localeCompare(y[0]),
    );
    const atuais = emOrdem.filter(([, l]) => l.versao >= a.versaoDoTexto);
    const antigas = emOrdem.filter(([, l]) => l.versao < a.versaoDoTexto);
    const minha = ultimas.get(ator.membroId);
    const lidoEm =
      minha && minha.versao >= a.versaoDoTexto ? minha.lidoEm : null;
    // Nome só de quem a pessoa já vê, inclusive o de quem publicou.
    const pessoas = veQuemLeu(ator, a)
      ? await pessoasDaEmpresa(tx, ator)
      : null;
    const nomes = (lista: typeof emOrdem) =>
      cuido && pessoas
        ? lista.flatMap(([membroId, l]) => {
            const p = pessoas.get(membroId);
            return p?.vejo ? [{ nome: p.nome, lidoEm: l.lidoEm }] : [];
          })
        : null;
    const publicou = [...(pessoas?.values() ?? [])].find(
      (p) => p.usuarioId === a.publicadoPor && p.vejo,
    );
    return {
      ...resumo(a, a.texto, await nomesDosLugares(tx)),
      unidadeId: a.unidadeId,
      edificacaoId: a.edificacaoId,
      situacao,
      publicadoPor: publicou?.nome ?? null,
      lidoEm,
      mudouDepoisDeLido: minha !== undefined && lidoEm === null,
      /** Null para quem não cuida, nos quatro. */
      leituras: cuido ? atuais.length : null,
      leiturasAntesDaEdicao: cuido ? antigas.length : null,
      quemLeu: nomes(atuais),
      quemLeuAntesDaEdicao: nomes(antigas),
      pode: {
        editar: cuido && situacao !== "arquivado",
        arquivar: cuido && situacao !== "arquivado",
        marcarComoLido: leio && !lidoEm,
      },
    };
  });
}

/** Onde a pessoa pode publicar. Null: em lugar nenhum. */
export async function opcoesDoAviso(ator: Ator) {
  if (!pode(ator, "brigada.mural")) return null;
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
    return {
      empresaInteira: cuidaDoMural(ator, {
        unidadeId: null,
        edificacaoId: null,
      }),
      unidades: unidades
        .filter((u) =>
          cuidaDoMural(ator, { unidadeId: u.id, edificacaoId: null }),
        )
        .map((u) => ({ id: u.id, nome: u.nome })),
      edificacoes: predios
        // Prédio aberto em unidade arquivada não é lugar para publicar.
        .filter((p) => unidades.some((u) => u.id === p.unidadeId))
        .filter((p) =>
          cuidaDoMural(ator, { unidadeId: p.unidadeId, edificacaoId: p.id }),
        )
        .map((p) => ({ id: p.id, nome: p.nome, unidadeId: p.unidadeId })),
    };
  });
}

/**
 * Os avisos importantes, vigentes, que UMA pessoa ainda não leu, para a ficha
 * dela. Quem leu um aviso só aparece para quem cuida dele e vê a brigada no
 * lugar dele (`fichaDoAviso`): quem não leu segue a mesma regra, aviso a
 * aviso. A própria pessoa vê os dela, como na pendência do mural. Só aceita
 * pessoa já conferida (`pessoaVista`). O aviso que não entra não é contado.
 */
export async function importantesPorLerDe(
  tx: Transacao,
  ator: Ator,
  pessoa: PessoaVista,
  hoje: Data = hojeEmBrasilia(),
) {
  const dela = { membroId: pessoa.id };
  const lidos = await minhasLeituras(tx, dela);
  return (await vigentes(tx, dela, hoje))
    .filter(
      (a) =>
        a.prioridade === "importante" &&
        !lidos.lidoEm(a) &&
        (pessoa.id === ator.membroId ||
          (cuidaDoMural(ator, a) && veQuemLeu(ator, a))),
    )
    .map((a) => ({
      id: a.id,
      titulo: a.titulo,
      valeDe: a.valeDe,
      unidadeId: a.unidadeId,
      edificacaoId: a.edificacaoId,
    }));
}

const soNomeEHora = (lista: { nome: string; lidoEm: Date }[] | null) =>
  lista?.map(({ nome, lidoEm }) => ({ nome, lidoEm })) ?? null;

/**
 * O que a janela do aviso recebe, campo a campo: o que sai daqui chega ao
 * navegador, então nada entra por espalhamento da ficha. Null como na ficha.
 * Só lê: quem marca como lido é `marcarComoLido`.
 */
export async function avisoDaJanela(
  ator: Ator,
  id: string,
  hoje: Data = hojeEmBrasilia(),
) {
  const f = await fichaDoAviso(ator, id, hoje);
  if (!f) return null;
  const opcoes = f.pode.editar ? await opcoesDoAviso(ator) : null;
  return {
    aviso: {
      id: f.id,
      versao: f.versao,
      titulo: f.titulo,
      texto: f.texto,
      prioridade: f.prioridade,
      valeDe: f.valeDe,
      valeAte: f.valeAte,
      lugar: f.lugar,
      situacao: f.situacao,
      publicadoPor: f.publicadoPor,
      mudouDepoisDeLido: f.mudouDepoisDeLido,
      leituras: f.leituras,
      leiturasAntesDaEdicao: f.leiturasAntesDaEdicao,
      quemLeu: soNomeEHora(f.quemLeu),
      quemLeuAntesDaEdicao: soNomeEHora(f.quemLeuAntesDaEdicao),
      pode: {
        editar: f.pode.editar,
        arquivar: f.pode.arquivar,
        marcarComoLido: f.pode.marcarComoLido,
      },
      // O lugar em id é do formulário: só para quem edita.
      ...(f.pode.editar && {
        unidadeId: f.unidadeId,
        edificacaoId: f.edificacaoId,
      }),
    },
    /** O que o passo Editar pede, para não fazer outra ida. */
    edicao: opcoes && { opcoes, hoje },
  };
}
