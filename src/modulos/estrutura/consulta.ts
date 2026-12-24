import "server-only";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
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

/**
 * As unidades com edificações e locais, na ordem da empresa, só o que a pessoa
 * alcança. Uma consulta só. Sem `arquivados`, o que foi arquivado não vem.
 * `unidade` e `edificacao` restringem a um lugar.
 */
export async function estruturaDaEmpresa(
  ator: Ator,
  {
    arquivados = false,
    unidadeId,
    edificacaoId,
  }: {
    arquivados?: boolean;
    unidadeId?: string;
    edificacaoId?: string;
  } = {},
): Promise<NoUnidade[]> {
  const linhas = await comContexto(contextoDe(ator), (tx) =>
    tx
      .select({ u: unidade, e: edificacao, l: local })
      .from(unidade)
      .leftJoin(edificacao, eq(edificacao.unidadeId, unidade.id))
      .leftJoin(local, eq(local.edificacaoId, edificacao.id))
      .where(
        edificacaoId
          ? eq(edificacao.id, edificacaoId)
          : unidadeId
            ? eq(unidade.id, unidadeId)
            : undefined,
      )
      .orderBy(
        asc(unidade.ordem),
        asc(unidade.criadoEm),
        asc(unidade.id),
        asc(edificacao.ordem),
        asc(edificacao.criadoEm),
        asc(edificacao.id),
        asc(local.ordem),
        asc(local.criadoEm),
        asc(local.id),
      ),
  );

  // Map guarda a ordem em que cada um apareceu, que é a da consulta.
  const unidades = new Map<string, typeof unidade.$inferSelect>();
  const edificacoes = new Map<string, typeof edificacao.$inferSelect>();
  const porPai = new Map<string, (typeof local.$inferSelect)[]>();
  for (const { u, e, l } of linhas) {
    unidades.set(u.id, u);
    if (e) edificacoes.set(e.id, e);
    if (l) {
      const chave = l.paiId ?? l.edificacaoId;
      const irmaos = porPai.get(chave);
      if (irmaos) irmaos.push(l);
      else porPai.set(chave, [l]);
    }
  }
  const edita = (lugar: Lugar) =>
    ator.concessoes.some((c) => c.permissao === EDITAR && toca(c, lugar));
  // O arquivado é só de quem pode mexer ali, peça o que pedir quem chamou.
  const mostrar = <T extends { arquivadoEm: Date | null }>(
    lista: T[],
    lugarDe: (item: T) => Lugar,
  ) => lista.filter((i) => !i.arquivadoEm || (arquivados && edita(lugarDe(i))));

  const galhos = (chave: string, lugar: Lugar): NoLocal[] =>
    mostrar(porPai.get(chave) ?? [], () => lugar).map((l) => {
      const arquivado = Boolean(l.arquivadoEm);
      const { nome, tipo, paiId } = l;
      return {
        id: l.id,
        nome,
        tipo,
        arquivado,
        versao: versaoDoNo({ nome, tipo, dentroDe: paiId, arquivado }),
        filhos: galhos(l.id, lugar),
      };
    });

  const contar = (chave: string): NoEdificacao["totais"] => {
    const total = { pavimentos: 0, setoresEAreas: 0 };
    for (const l of porPai.get(chave) ?? []) {
      if (l.arquivadoEm) continue;
      const dentro = contar(l.id);
      const pavimento = l.tipo === "pavimento" ? 1 : 0;
      total.pavimentos += pavimento + dentro.pavimentos;
      total.setoresEAreas += 1 - pavimento + dentro.setoresEAreas;
    }
    return total;
  };

  return mostrar([...unidades.values()], (u) => ({ unidadeId: u.id }))
    .filter((u) => ve(ator, { unidadeId: u.id }))
    .map((u) => {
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
          const lugar = { unidadeId: u.id, edificacaoId: e.id };
          return {
            id: e.id,
            nome: e.nome,
            arquivado: fora,
            versao: versaoDoNo({
              nome: e.nome,
              dentroDe: u.id,
              arquivado: fora,
            }),
            podeEditar: edita(lugar),
            totais: contar(e.id),
            locais: galhos(e.id, lugar),
          };
        }),
      };
    });
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Para a tela de uma edificação. A arquivada vem para quem pode mexer nela, para
 * abrir só para leitura: confira `unidade.arquivado` e `edificacao.arquivado`.
 */
export async function arvoreDaEdificacao(
  ator: Ator,
  edificacaoId: string,
  { arquivados = false } = {},
): Promise<{ unidade: NoUnidade; edificacao: NoEdificacao } | null> {
  if (!UUID.test(edificacaoId)) return null;
  const [u] = await estruturaDaEmpresa(ator, {
    arquivados: true,
    edificacaoId,
  });
  const achada = u?.edificacoes[0];
  if (!achada) return null;
  const vivos = (lista: NoLocal[]): NoLocal[] =>
    lista
      .filter((l) => !l.arquivado)
      .map((l) => ({ ...l, filhos: vivos(l.filhos) }));
  return {
    unidade: u,
    edificacao: arquivados
      ? achada
      : { ...achada, locais: vivos(achada.locais) },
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
