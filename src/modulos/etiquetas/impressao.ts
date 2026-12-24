import "server-only";
import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { comContexto } from "@/db/cliente";
import { env } from "@/env";
import { descrever } from "@/modulos/equipamentos/atributos";
import {
  anotar,
  auditar,
  ETIQUETAS,
  exigirEmAlgumLugar,
  exigirNasEdificacoes,
  noAlcance,
  SEM_ESTE,
  VER,
} from "@/modulos/equipamentos/comum";
import {
  DO_TIPO,
  ehCodigo,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { equipamento } from "@/modulos/equipamentos/schema";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao } from "@/modulos/organizacoes/schema";
import { caminhoDaEtiqueta, situacaoDaImpressao } from "./endereco";
import { svgDoQr } from "./qr";

export const ETIQUETAS_POR_VEZ = 200;

const ehId = (v: unknown): v is string => z.guid().safeParse(v).success;

export type FiltrosDeEtiquetas = {
  tipo?: Tipo;
  unidadeId?: string;
  edificacaoId?: string;
  /** Sem dizer: só as que faltam. Com `ids`, é ignorado. */
  mostrar?: "faltam" | "codigo_antigo" | "todas";
  /** Os escolhidos na lista, na ficha ou no cadastro. */
  ids?: string[];
};

export type Etiqueta = {
  id: string;
  codigo: string;
  tipo: Tipo;
  /** "Extintor". */
  nomeDoTipo: string;
  /** "Pó ABC, 6 kg". */
  descricao: string;
  /** O código escrito na última impressão; null se nunca foi impressa. */
  codigoImpresso: string | null;
  /** Null quando a impressão está bloqueada. */
  svg: string | null;
};

/**
 * As etiquetas que a pessoa pode imprimir, até 200. `total` é o que o filtro
 * acha, para a tela dizer que há mais. `retirados` são os escolhidos que saíram
 * de uso: não têm etiqueta, e a tela avisa.
 */
export async function listarEtiquetas(
  ator: Ator,
  filtros: FiltrosDeEtiquetas = {},
) {
  exigirEmAlgumLugar(ator, ETIQUETAS);
  const impressao = situacaoDaImpressao(env.NODE_ENV, env.BETTER_AUTH_URL);
  const origem = new URL(env.BETTER_AUTH_URL).origin;
  // Antes de filtrar ou consultar: cortar calado escondia os do fim.
  if (Array.isArray(filtros.ids) && filtros.ids.length > ETIQUETAS_POR_VEZ) {
    return {
      impressao,
      total: filtros.ids.length,
      passouDoTeto: true,
      retirados: [] as string[],
      itens: [] as Etiqueta[],
    };
  }
  const escolhidos = Array.isArray(filtros.ids)
    ? filtros.ids.filter(ehId)
    : null;
  const tipo = TIPOS.find((t) => t === filtros.tipo);
  // Precisa das duas permissões no mesmo prédio.
  const alcance = and(noAlcance(ator, VER), noAlcance(ator, ETIQUETAS));
  const onde = and(
    alcance,
    tipo ? eq(equipamento.tipo, tipo) : undefined,
    ehId(filtros.unidadeId)
      ? eq(edificacao.unidadeId, filtros.unidadeId)
      : undefined,
    ehId(filtros.edificacaoId)
      ? eq(equipamento.edificacaoId, filtros.edificacaoId)
      : undefined,
    escolhidos
      ? escolhidos.length > 0
        ? inArray(equipamento.id, escolhidos)
        : sql`false`
      : filtros.mostrar === "todas"
        ? undefined
        : filtros.mostrar === "codigo_antigo"
          ? and(
              isNotNull(equipamento.etiquetaCodigo),
              ne(equipamento.etiquetaCodigo, equipamento.codigo),
            )
          : isNull(equipamento.etiquetaImpressaEm),
  );
  return comContexto(contextoDe(ator), async (tx) => {
    const emUso = and(onde, ne(equipamento.situacao, "retirado"));
    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(emUso);
    const linhas = await tx
      .select({ q: equipamento })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(emUso)
      .orderBy(equipamento.tipo, sql`${equipamento.codigoOrdem} collate "C"`)
      .limit(ETIQUETAS_POR_VEZ);
    const retirados = escolhidos
      ? await tx
          .select({ codigo: equipamento.codigo })
          .from(equipamento)
          .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
          .where(and(onde, eq(equipamento.situacao, "retirado")))
      : [];
    return {
      impressao,
      total,
      passouDoTeto: total > ETIQUETAS_POR_VEZ,
      retirados: retirados.map((r) => r.codigo),
      itens: linhas.map(
        ({ q }): Etiqueta => ({
          id: q.id,
          codigo: q.codigo,
          tipo: q.tipo,
          nomeDoTipo: DO_TIPO[q.tipo].nome,
          descricao: descrever(q.tipo, q.atributos),
          codigoImpresso: q.etiquetaCodigo,
          svg:
            impressao === "bloqueada"
              ? null
              : svgDoQr(origem + caminhoDaEtiqueta(q.qr)),
        }),
      ),
    };
  });
}

const RECARREGUE = "Recarregue a página e tente de novo.";

const impressas = z
  .array(
    z.object(
      {
        id: z.guid(RECARREGUE),
        codigo: z.string(RECARREGUE).refine(ehCodigo, RECARREGUE),
      },
      RECARREGUE,
    ),
    RECARREGUE,
  )
  .min(1, "Escolha ao menos um equipamento.")
  .max(ETIQUETAS_POR_VEZ, `Marque até ${ETIQUETAS_POR_VEZ} por vez.`);

/**
 * A pessoa confirmou que as etiquetas saíram. Cada item traz o código que foi
 * para o papel, conferido com o do equipamento: se não bate (mudou nesse meio
 * tempo, ou veio inventado), não marca, e a etiqueta continua faltando. A
 * versão do equipamento não muda, para não atrapalhar quem está editando.
 */
export function marcarEtiquetasImpressas(
  ator: Ator,
  itens: unknown,
  ip: string,
): Promise<{
  marcadas: number;
  retirados: string[];
  /** O código de hoje de quem precisa ser impresso de novo. */
  codigoMudou: string[];
}> {
  const lido = impressas.safeParse(itens);
  if (!lido.success) throw new RegraDeNegocio(lido.error.issues[0].message);
  const codigos = new Map(lido.data.map((i) => [i.id, i.codigo]));
  return naFila(ator, async (tx, atual) => {
    exigirEmAlgumLugar(atual, ETIQUETAS);
    const achados = await tx
      .select()
      .from(equipamento)
      .where(inArray(equipamento.id, [...codigos.keys()]));
    if (achados.length !== codigos.size) throw new RegraDeNegocio(SEM_ESTE);
    const predios = achados.map((e) => e.edificacaoId);
    await exigirNasEdificacoes(tx, atual, VER, predios);
    await exigirNasEdificacoes(tx, atual, ETIQUETAS, predios);
    const emUso = achados.filter((e) => e.situacao !== "retirado");
    const valem = emUso.filter((e) => e.codigo === codigos.get(e.id));
    const agora = new Date();
    for (const e of valem) {
      await tx
        .update(equipamento)
        .set({
          etiquetaImpressaEm: agora,
          etiquetaCodigo: codigos.get(e.id),
        })
        .where(eq(equipamento.id, e.id));
    }
    await anotar(
      tx,
      atual,
      "etiqueta_impressa",
      valem.map((e) => ({
        equipamentoId: e.id,
        dados: { codigo: codigos.get(e.id) },
      })),
    );
    if (valem.length > 0) {
      await auditar(
        tx,
        atual,
        ip,
        "equipamento.etiqueta_impressa",
        valem.map((e) => e.id),
      );
    }
    return {
      marcadas: valem.length,
      retirados: achados
        .filter((e) => e.situacao === "retirado")
        .map((e) => e.codigo),
      codigoMudou: emUso
        .filter((e) => e.codigo !== codigos.get(e.id))
        .map((e) => e.codigo),
    };
  });
}
