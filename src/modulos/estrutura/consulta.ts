import "server-only";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { leituraDividida, vez } from "@/modulos/comum/leitura-dividida";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { contarSoAqui, EDITAR } from "./comum";
import { versaoDoNo } from "./regras";
import { local } from "./schema";

// Quem vê o quê: os nomes de um lugar aparecem para quem tem qualquer
// permissão que o alcance (o brigadista precisa deles na ronda). Mexer é com
// "empresa.estrutura".

export type NoLocal = {
  id: string;
  nome: string;
  tipo: "pavimento" | "setor" | "area";
  /** Arquivado ele mesmo. O que está dentro de um arquivado também está fora. */
  arquivado: boolean;
  versao: string;
  filhos: NoLocal[];
};

export type NoEdificacao = {
  id: string;
  nome: string;
  arquivado: boolean;
  versao: string;
  /** Renomear, arquivar e tudo o que é local. */
  podeEditar: boolean;
  /** Só o que está à vista: nem arquivado, nem dentro de arquivado. */
  totais: { pavimentos: number; setoresEAreas: number };
  /** Vazio na lista: os locais vêm em `arvoreDaEdificacao`. */
  locais: NoLocal[];
};

export type NoUnidade = {
  id: string;
  nome: string;
  arquivado: boolean;
  versao: string;
  /** Renomear a unidade, criar e ordenar edificações. */
  podeEditar: boolean;
  edificacoes: NoEdificacao[];
};

type Lugar = { unidadeId: string; edificacaoId?: string };

/** A concessão toca este lugar? Uma em um prédio também mostra a unidade. */
const toca = (
  c: { unidadeId: string | null; edificacaoId: string | null },
  { unidadeId, edificacaoId }: Lugar,
) =>
  !c.unidadeId ||
  (c.unidadeId === unidadeId &&
    (!edificacaoId || !c.edificacaoId || c.edificacaoId === edificacaoId));

const ve = (ator: Ator, lugar: Lugar) =>
  ator.concessoes.some((c) => toca(c, lugar));

type Totais = NoEdificacao["totais"];
type LinhaDeLocal = typeof local.$inferSelect;

/**
 * Pavimentos e setores ou áreas de cada edificação, contados no banco. A
 * recursão desce só pelo que está ativo: o que está dentro de um arquivado não
 * conta.
 */
async function contarLocais(tx: Transacao): Promise<Map<string, Totais>> {
  const { rows } = await tx.execute(sql`
    with recursive vivos as (
      select id, edificacao_id, tipo from ${local}
       where pai_id is null and arquivado_em is null
      union all
      select f.id, f.edificacao_id, f.tipo from ${local} f
        join vivos v on f.pai_id = v.id
       where f.arquivado_em is null
    )
    select edificacao_id as id,
           count(*) filter (where tipo = 'pavimento')::int as pavimentos,
           count(*) filter (where tipo <> 'pavimento')::int as areas
      from vivos group by edificacao_id`);
  return new Map(
    (rows as { id: string; pavimentos: number; areas: number }[]).map((r) => [
      r.id,
      { pavimentos: r.pavimentos, setoresEAreas: r.areas },
    ]),
  );
}

/**
 * Monta unidades e edificações já filtradas pelo alcance de quem pede, com a
 * função que monta os locais de cada uma.
 */
function montar(
  ator: Ator,
  linhas: {
    u: typeof unidade.$inferSelect;
    e: typeof edificacao.$inferSelect | null;
  }[],
  arquivados: boolean,
  totais: Map<string, Totais>,
) {
  // Map guarda a ordem em que cada um apareceu, que é a da consulta.
  const unidades = new Map<string, typeof unidade.$inferSelect>();
  const edificacoes = new Map<string, typeof edificacao.$inferSelect>();
  for (const { u, e } of linhas) {
    unidades.set(u.id, u);
    if (e) edificacoes.set(e.id, e);
  }
  const edita = (lugar: Lugar) =>
    ator.concessoes.some((c) => c.permissao === EDITAR && toca(c, lugar));
  // O arquivado é só de quem pode mexer ali, peça o que pedir quem chamou.
  const mostrar = <T extends { arquivadoEm: Date | null }>(
    lista: T[],
    lugarDe: (item: T) => Lugar,
  ) => lista.filter((i) => !i.arquivadoEm || (arquivados && edita(lugarDe(i))));

  return mostrar([...unidades.values()], (u) => ({ unidadeId: u.id }))
    .filter((u) => ve(ator, { unidadeId: u.id }))
    .map((u): NoUnidade => {
      const arquivado = Boolean(u.arquivadoEm);
      const daqui = [...edificacoes.values()].filter(
        (e) =>
          e.unidadeId === u.id &&
          ve(ator, { unidadeId: u.id, edificacaoId: e.id }),
      );
      return {
        id: u.id,
        nome: u.nome,
        arquivado,
        versao: versaoDoNo({ nome: u.nome, arquivado }),
        podeEditar: pode(ator, EDITAR, { unidadeId: u.id }),
        edificacoes: mostrar(daqui, (e) => ({
          unidadeId: u.id,
          edificacaoId: e.id,
        })).map((e) => {
          const fora = Boolean(e.arquivadoEm);
          return {
            id: e.id,
            nome: e.nome,
            arquivado: fora,
            versao: versaoDoNo({
              nome: e.nome,
              dentroDe: u.id,
              arquivado: fora,
            }),
            podeEditar: edita({ unidadeId: u.id, edificacaoId: e.id }),
            totais: totais.get(e.id) ?? { pavimentos: 0, setoresEAreas: 0 },
            locais: [],
          };
        }),
      };
    });
}

const ORDEM = [
  asc(unidade.ordem),
  asc(unidade.criadoEm),
  asc(unidade.id),
  asc(edificacao.ordem),
  asc(edificacao.criadoEm),
  asc(edificacao.id),
];

/**
 * A lista: unidades e edificações na ordem da empresa, só o que a pessoa
 * alcança, com os totais de locais. Sem `arquivados`, o que foi arquivado não
 * vem. Os locais em si vêm de `arvoreDaEdificacao`.
 */
export async function estruturaDaEmpresa(
  ator: Ator,
  { arquivados = false } = {},
): Promise<NoUnidade[]> {
  return comContexto(contextoDe(ator), async (tx) => {
    const linhas = await tx
      .select({ u: unidade, e: edificacao })
      .from(unidade)
      .leftJoin(edificacao, eq(edificacao.unidadeId, unidade.id))
      .orderBy(...ORDEM);
    return montar(ator, linhas, arquivados, await contarLocais(tx));
  });
}

function lerLinhas(ator: Ator, edificacaoId: string) {
  return comContexto(contextoDe(ator), (tx) =>
    tx
      .select({ u: unidade, e: edificacao, l: local })
      .from(unidade)
      .innerJoin(edificacao, eq(edificacao.unidadeId, unidade.id))
      .leftJoin(local, eq(local.edificacaoId, edificacao.id))
      .where(eq(edificacao.id, edificacaoId))
      .orderBy(asc(local.ordem), asc(local.criadoEm), asc(local.id)),
  );
}

/** Só as linhas são divididas: a montagem e o corte são de cada pedido. */
const dividirLinhas = leituraDividida<Awaited<ReturnType<typeof lerLinhas>>>();

/**
 * Para a tela de uma edificação. A arquivada vem para quem pode mexer nela, para
 * abrir só para leitura: confira `unidade.arquivado` e `edificacao.arquivado`.
 */
export async function arvoreDaEdificacao(
  ator: Ator,
  edificacaoId: string,
  { arquivados = false } = {},
): Promise<{ unidade: NoUnidade; edificacao: NoEdificacao } | null> {
  if (!ehId(edificacaoId)) return null;
  // O banco não olha a caixa; o que compara texto aqui, olha.
  const predio = edificacaoId.toLowerCase();
  // Por empresa: o id da edificação vem do endereço, e pode ser de outra.
  const linhas = await dividirLinhas(ator.organizacaoId, predio, () =>
    lerLinhas(ator, predio),
  );
  await vez();

  const porPai = new Map<string, LinhaDeLocal[]>();
  for (const { l } of linhas) {
    if (!l) continue;
    const chave = l.paiId ?? l.edificacaoId;
    const irmaos = porPai.get(chave);
    if (irmaos) irmaos.push(l);
    else porPai.set(chave, [l]);
  }
  const total: Totais = { pavimentos: 0, setoresEAreas: 0 };
  const contar = (chave: string) => {
    for (const l of porPai.get(chave) ?? []) {
      if (l.arquivadoEm) continue;
      if (l.tipo === "pavimento") total.pavimentos++;
      else total.setoresEAreas++;
      contar(l.id);
    }
  };
  contar(predio);

  const [u] = montar(ator, linhas, true, new Map([[predio, total]]));
  const achada = u?.edificacoes[0];
  if (!achada) return null;

  // Arquivado, só quem mexe no prédio vê.
  const comArquivados = arquivados && achada.podeEditar;
  const galhos = (chave: string): NoLocal[] =>
    (porPai.get(chave) ?? [])
      .filter((l) => comArquivados || !l.arquivadoEm)
      .map((l) => {
        const arquivado = Boolean(l.arquivadoEm);
        const { nome, tipo, paiId } = l;
        return {
          id: l.id,
          nome,
          tipo,
          arquivado,
          versao: versaoDoNo({ nome, tipo, dentroDe: paiId, arquivado }),
          filhos: galhos(l.id),
        };
      });
  return {
    unidade: u,
    edificacao: { ...achada, locais: galhos(predio) },
  };
}

/**
 * Quantas pessoas têm cargo ou permissão só dentro de cada lugar (pelo id): o
 * aviso de quem vai arquivar. Só os lugares que a pessoa pode editar.
 */
export async function pessoasSoAqui(
  ator: Ator,
): Promise<Record<string, number>> {
  const lugares = await comContexto(contextoDe(ator), contarSoAqui);
  const total: Record<string, number> = {};
  for (const [id, lugar] of lugares) {
    if (ator.concessoes.some((c) => c.permissao === EDITAR && toca(c, lugar))) {
      total[id] = lugar.pessoas;
    }
  }
  return total;
}

/**
 * O passo 2 do painel: há pelo menos um local ativo, em edificação e unidade
 * ativas. Um na raiz basta: o que está dentro depende dele. Conta o que a pessoa
 * vê.
 */
export async function estruturaPronta(ator: Ator): Promise<boolean> {
  const { concessoes } = ator;
  if (concessoes.length === 0) return false;
  // Sem nada que alcance a empresa inteira, só os lugares das concessões.
  const alcance = concessoes.some((c) => !c.unidadeId)
    ? undefined
    : or(
        ...concessoes.map((c) =>
          c.edificacaoId
            ? eq(edificacao.id, c.edificacaoId)
            : eq(unidade.id, c.unidadeId as string),
        ),
      );
  const achados = await comContexto(contextoDe(ator), (tx) =>
    tx
      .select({ id: local.id })
      .from(local)
      .innerJoin(edificacao, eq(edificacao.id, local.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          isNull(local.paiId),
          isNull(local.arquivadoEm),
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
          alcance,
        ),
      )
      .limit(1),
  );
  return achados.length > 0;
}
