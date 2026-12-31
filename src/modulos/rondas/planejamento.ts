import "server-only";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { emDia } from "./ciclo";
import { auditar, exigirEmAlgumLugar, lerId, MUDOU, SEM_ESTE } from "./comum";
import { porEmDia } from "./consulta";
import { lerTipo } from "./modelos";
import {
  DIAS_PARA_FAZER,
  hojeDasRondas,
  mesDe,
  primeiroMesValido,
  REPETICOES,
  somarAoMes,
} from "./regras";
import { programacao, ronda } from "./schema";

// Planejar vale na unidade inteira: a programação pode cobrir qualquer prédio
// dela, inclusive os que ainda serão criados.
const PLANEJAR = "rondas.planejar" as const;

const forma = z.object({
  unidadeId: z.guid(),
  /** Null: todas as edificações. */
  edificacaoIds: z.array(z.guid()).max(500).nullable(),
  repeticao: z.number().refine((n) => REPETICOES.includes(n as 1)),
  dia: z
    .number()
    .refine((n) => DIAS_PARA_FAZER.includes(n as 5))
    .nullable(),
  /** 0 é este mês; até 5 à frente. */
  comecaEm: z.number().int().min(0).max(5).default(0),
  definirPorPavimento: z.boolean().default(false),
});

function lerForma(pedido: unknown) {
  const lido = forma.safeParse(pedido);
  if (lido.success) return lido.data;
  const campo = String(lido.error.issues[0]?.path[0]);
  throw new RegraDeNegocio(
    campo === "unidadeId" ? "Escolha a unidade." : "Confira os campos.",
    campo,
  );
}

async function conferirLugares(
  tx: Parameters<Parameters<typeof naFila>[1]>[0],
  unidadeId: string,
  edificacaoIds: string[] | null,
  /** As que a programação já tinha: seguem valendo, arquivadas ou mudadas. */
  jaEstavam: string[] = [],
) {
  const [u] = await tx.select().from(unidade).where(eq(unidade.id, unidadeId));
  if (!u || u.arquivadoEm) {
    throw new RegraDeNegocio("Escolha a unidade.", "unidadeId");
  }
  if (!edificacaoIds) return;
  if (edificacaoIds.length === 0) {
    throw new RegraDeNegocio(
      "Escolha pelo menos uma edificação.",
      "edificacaoIds",
    );
  }
  const achadas = await tx
    .select({
      id: edificacao.id,
      unidadeId: edificacao.unidadeId,
      arquivadoEm: edificacao.arquivadoEm,
    })
    .from(edificacao)
    .where(
      and(
        inArray(edificacao.id, edificacaoIds),
        // Recusar a que já estava travaria o "Mudar": a janela não desenha a
        // arquivada nem a que mudou de unidade, mas manda o id dela de volta.
        // Guardada, torna a valer se for reativada ou voltar. A ronda não a
        // pega enquanto isso: lê só o que é da unidade dela hoje.
        or(
          and(
            eq(edificacao.unidadeId, unidadeId),
            isNull(edificacao.arquivadoEm),
          ),
          inArray(edificacao.id, jaEstavam),
        ),
      ),
    );
  if (achadas.length !== edificacaoIds.length) {
    throw new RegraDeNegocio(SEM_ESTE);
  }
  // Sem nenhuma ativa e daqui a ronda nunca nasceria, e na janela nenhuma
  // caixa estaria marcada.
  if (!achadas.some((a) => a.unidadeId === unidadeId && !a.arquivadoEm)) {
    throw new RegraDeNegocio(
      "Escolha pelo menos uma edificação.",
      "edificacaoIds",
    );
  }
}

/** Todos os passos, antes de mudar ou parar o que os meses pulados usariam. */
async function tudoEmDia(tx: Transacao, hoje?: string) {
  while ((await emDia(tx, hoje)).falta);
}

/** Os meses atrasados se acertam antes, cada um na sua transação. */
function emOrdem<T>(ator: Ator, fn: Parameters<typeof naFila<T>>[1]) {
  return porEmDia(ator).then(() => naFila(ator, fn));
}

export function criarProgramacoes(
  ator: Ator,
  pedido: { tipos?: unknown } & Record<string, unknown>,
  ip: string,
) {
  exigirEmAlgumLugar(ator, PLANEJAR);
  const p = lerForma(pedido);
  const pedidos = pedido.tipos;
  if (!Array.isArray(pedidos) || pedidos.length === 0) {
    throw new RegraDeNegocio("Escolha pelo menos um tipo.", "tipos");
  }
  const tipos = [...new Set(pedidos.map(lerTipo))];
  const ids = p.edificacaoIds && [...new Set(p.edificacaoIds)];

  return emOrdem(ator, async (tx, atual) => {
    exigir(atual, PLANEJAR, { unidadeId: p.unidadeId });
    await conferirLugares(tx, p.unidadeId, ids);
    const hoje = hojeDasRondas();
    // Antes: fecha o que venceu e encerra o "só uma vez" que já passou.
    await tudoEmDia(tx, hoje);
    // Sem equipamento do tipo, a programação espera (especificação, seção 5).
    const mesInicial = primeiroMesValido(
      somarAoMes(mesDe(hoje), p.comecaEm),
      p.dia,
      hoje,
    );
    const criadas = await tx
      .insert(programacao)
      .values(
        tipos.map((tipo) => ({
          organizacaoId: atual.organizacaoId,
          unidadeId: p.unidadeId,
          tipo,
          edificacaoIds: ids,
          repeticao: p.repeticao,
          dia: p.dia,
          mesInicial,
          definirPorPavimento: p.definirPorPavimento,
        })),
      )
      .onConflictDoNothing()
      .returning();
    if (criadas.length !== tipos.length) {
      throw new RegraDeNegocio("Já está na programação.", "tipos");
    }
    await tudoEmDia(tx, hoje);
    for (const c of criadas) {
      await auditar(tx, atual, ip, "programacao.criada", "programacao", c.id, {
        tipo: c.tipo,
        unidadeId: c.unidadeId,
        edificacaoIds: ids,
        repeticao: c.repeticao,
        dia: c.dia,
        mesInicial,
      });
    }
    const [{ length }] = [
      await tx
        .select({ id: ronda.id })
        .from(ronda)
        .where(
          inArray(
            ronda.programacaoId,
            criadas.map((c) => c.id),
          ),
        ),
    ];
    return { ids: criadas.map((c) => c.id), rondas: length };
  });
}

/** "Mudar": vale a partir da próxima ronda, porque a atual copiou o que tinha. */
export function mudarProgramacao(
  ator: Ator,
  pedido: { id: unknown; versao: number } & Record<string, unknown>,
  ip: string,
) {
  exigirEmAlgumLugar(ator, PLANEJAR);
  const id = lerId(pedido.id);
  return emOrdem(ator, async (tx, atual) => {
    const [antes] = await tx
      .select()
      .from(programacao)
      .where(eq(programacao.id, id));
    if (!antes) throw new RegraDeNegocio(SEM_ESTE);
    exigir(atual, PLANEJAR, { unidadeId: antes.unidadeId });
    // Os meses que faltam nascem com o que valia até aqui.
    await tudoEmDia(tx);
    if (antes.versao !== pedido.versao || antes.paradaEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    const p = lerForma({ ...pedido, unidadeId: antes.unidadeId });
    const ids = p.edificacaoIds && [...new Set(p.edificacaoIds)];
    // Aqui não há campo de unidade na tela: a recusa vai para o aviso geral.
    const [dona] = await tx
      .select({ arquivadoEm: unidade.arquivadoEm })
      .from(unidade)
      .where(eq(unidade.id, antes.unidadeId));
    if (dona?.arquivadoEm) {
      throw new RegraDeNegocio("Esta unidade está arquivada. Reative antes.");
    }
    await conferirLugares(
      tx,
      antes.unidadeId,
      ids,
      antes.edificacaoIds ?? undefined,
    );
    const depois = {
      edificacaoIds: ids,
      repeticao: p.repeticao,
      dia: p.dia,
      definirPorPavimento: p.definirPorPavimento,
    };
    await tx
      .update(programacao)
      .set({ ...depois, versao: antes.versao + 1 })
      .where(eq(programacao.id, id));
    await auditar(tx, atual, ip, "programacao.mudada", "programacao", id, {
      antes: {
        edificacaoIds: antes.edificacaoIds,
        repeticao: antes.repeticao,
        dia: antes.dia,
        definirPorPavimento: antes.definirPorPavimento,
      },
      depois,
    });
  });
}

export function pararProgramacao(
  ator: Ator,
  pedido: { id: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, PLANEJAR);
  const id = lerId(pedido.id);
  return emOrdem(ator, async (tx, atual) => {
    const [antes] = await tx
      .select()
      .from(programacao)
      .where(eq(programacao.id, id));
    if (!antes) throw new RegraDeNegocio(SEM_ESTE);
    exigir(atual, PLANEJAR, { unidadeId: antes.unidadeId });
    if (antes.paradaEm) return;
    await tudoEmDia(tx);
    await tx
      .update(programacao)
      .set({ paradaEm: new Date(), versao: antes.versao + 1 })
      .where(eq(programacao.id, id));
    await auditar(tx, atual, ip, "programacao.parada", "programacao", id);
  });
}
