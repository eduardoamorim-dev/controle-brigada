import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  type Item,
  MODELOS,
  problemaDoChecklist,
  VALE_PARA,
} from "./checklists";
import { auditar, lerTexto, MUDOU, RECARREGUE } from "./comum";
import { checklist, checklistRascunho } from "./schema";

// Os checklists da empresa: versões publicadas, que não mudam, e um rascunho.

const EDITAR = "rondas.editar_checklists" as const;

export function lerTipo(valor: unknown): Tipo {
  const tipo = TIPOS.find((t) => t === valor);
  if (!tipo) throw new RegraDeNegocio(RECARREGUE);
  return tipo;
}

/**
 * A versão em vigor. A empresa que ainda não tem ganha a cópia do modelo na
 * primeira vez que precisa dela.
 */
export async function vigente(tx: Transacao, ator: Ator, tipo: Tipo) {
  const ultima = () =>
    tx
      .select()
      .from(checklist)
      .where(eq(checklist.tipo, tipo))
      .orderBy(desc(checklist.versao))
      .limit(1);
  const [atual] = await ultima();
  if (atual) return atual;
  await tx
    .insert(checklist)
    .values({
      organizacaoId: ator.organizacaoId,
      tipo,
      versao: 1,
      itens: MODELOS[tipo],
    })
    .onConflictDoNothing();
  const [criada] = await ultima();
  return criada;
}

export async function versao(tx: Transacao, tipo: Tipo, numero: number) {
  const [achada] = await tx
    .select()
    .from(checklist)
    .where(and(eq(checklist.tipo, tipo), eq(checklist.versao, numero)));
  return achada;
}

const condicao = z.object({
  campo: z.string().max(30),
  em: z.array(z.string().max(40)).max(20).optional(),
  fora: z.array(z.string().max(40)).max(20).optional(),
});

/** O "vale para" só usa campo e valor que o tipo tem. */
function lerCondicao(tipo: Tipo, c: z.output<typeof condicao>) {
  const campos = VALE_PARA[tipo];
  const valores = c.em ?? c.fora;
  if (
    !Object.hasOwn(campos, c.campo) ||
    !valores?.length ||
    (c.em && c.fora) ||
    valores.some((v) => !campos[c.campo].includes(v))
  ) {
    throw new RegraDeNegocio("Escolha para quais vale.");
  }
  return c;
}

/** Os ids que a empresa já usou neste tipo, nas versões e no rascunho. */
async function idsConhecidos(tx: Transacao, tipo: Tipo) {
  const versoes = await tx
    .select({ itens: checklist.itens })
    .from(checklist)
    .where(eq(checklist.tipo, tipo));
  const [rascunho] = await tx
    .select({ itens: checklistRascunho.itens })
    .from(checklistRascunho)
    .where(eq(checklistRascunho.tipo, tipo));
  return new Set(
    [
      ...MODELOS[tipo],
      ...versoes.flatMap((v) => v.itens),
      ...(rascunho?.itens ?? []),
    ].map((i) => i.id),
  );
}

const forma = z
  .array(
    z.object({
      id: z.string().max(60),
      pergunta: z.string(),
      comoVerificar: z.string(),
      problema: z.string(),
      critico: z.boolean(),
      vale: z.array(condicao).max(5),
    }),
  )
  .max(30);

/** Confere o que veio do navegador. O `prazo` vem do modelo, nunca de fora. */
function lerItens(tipo: Tipo, valor: unknown): Item[] {
  const lido = forma.safeParse(valor);
  if (!lido.success) throw new RegraDeNegocio(RECARREGUE);
  const ids = new Set<string>();
  return lido.data.map((i) => {
    if (!i.id || ids.has(i.id)) throw new RegraDeNegocio(RECARREGUE);
    ids.add(i.id);
    const prazo = MODELOS[tipo].find((m) => m.id === i.id)?.prazo;
    return {
      ...i,
      vale: i.vale.map((c) => lerCondicao(tipo, c)),
      pergunta: lerTexto(i.pergunta, {
        min: 5,
        max: 160,
        recado: "Escreva a pergunta, com 5 a 160 letras.",
      }),
      comoVerificar: lerTexto(i.comoVerificar, {
        max: 300,
        recado: "Escreva como verificar com até 300 letras.",
      }),
      problema: lerTexto(i.problema, {
        min: 3,
        max: 80,
        recado: "Dê um nome ao problema.",
      }),
      ...(prazo && { prazo }),
    };
  });
}

/** `revisao`: a do rascunho que a tela leu (0 se não havia). */
async function gravarRascunho(
  tx: Transacao,
  ator: Ator,
  tipo: Tipo,
  revisao: number,
  itens: Item[] | null,
) {
  const [atual] = await tx
    .select()
    .from(checklistRascunho)
    .where(eq(checklistRascunho.tipo, tipo));
  if ((atual?.versao ?? 0) !== revisao) throw new RegraDeNegocio(MUDOU);
  const valores = {
    itens,
    alteradoPor: ator.usuarioId,
    versao: revisao + 1,
  };
  await tx
    .insert(checklistRascunho)
    .values({ organizacaoId: ator.organizacaoId, tipo, ...valores })
    .onConflictDoUpdate({
      target: [checklistRascunho.organizacaoId, checklistRascunho.tipo],
      set: valores,
    });
  return revisao + 1;
}

export function salvarRascunho(
  ator: Ator,
  pedido: { tipo: unknown; revisao: number; itens: unknown },
) {
  exigir(ator, EDITAR, {});
  const tipo = lerTipo(pedido.tipo);
  const itens = lerItens(tipo, pedido.itens);
  return naFila(ator, async (tx, atual) => {
    exigir(atual, EDITAR, {});
    // O id é por onde se reconhece o mesmo problema: item novo ganha um do
    // servidor, e nada de fora escolhe um reservado.
    const conhecidos = await idsConhecidos(tx, tipo);
    const comIds = itens.map((i) =>
      conhecidos.has(i.id) ? i : { ...i, id: randomUUID() },
    );
    return gravarRascunho(tx, atual, tipo, pedido.revisao, comIds);
  });
}

export function descartarRascunho(
  ator: Ator,
  pedido: { tipo: unknown; revisao: number },
) {
  exigir(ator, EDITAR, {});
  const tipo = lerTipo(pedido.tipo);
  return naFila(ator, async (tx, atual) => {
    exigir(atual, EDITAR, {});
    return gravarRascunho(tx, atual, tipo, pedido.revisao, null);
  });
}

/** Traz o modelo para o rascunho; só vale depois de publicado. */
export function voltarAoPadrao(
  ator: Ator,
  pedido: { tipo: unknown; revisao: number },
) {
  exigir(ator, EDITAR, {});
  const tipo = lerTipo(pedido.tipo);
  return naFila(ator, async (tx, atual) => {
    exigir(atual, EDITAR, {});
    return gravarRascunho(tx, atual, tipo, pedido.revisao, MODELOS[tipo]);
  });
}

export function publicar(
  ator: Ator,
  pedido: { tipo: unknown; revisao: number },
  ip: string,
) {
  exigir(ator, EDITAR, {});
  const tipo = lerTipo(pedido.tipo);
  return naFila(ator, async (tx, atual) => {
    exigir(atual, EDITAR, {});
    const [rascunho] = await tx
      .select()
      .from(checklistRascunho)
      .where(eq(checklistRascunho.tipo, tipo));
    if (!rascunho?.itens || rascunho.versao !== pedido.revisao) {
      throw new RegraDeNegocio(MUDOU);
    }
    const problema = problemaDoChecklist(tipo, rascunho.itens);
    if (problema) throw new RegraDeNegocio(problema);
    const antes = await vigente(tx, atual, tipo);
    const nova = antes.versao + 1;
    await tx.insert(checklist).values({
      organizacaoId: atual.organizacaoId,
      tipo,
      versao: nova,
      itens: rascunho.itens,
      publicadoPor: atual.usuarioId,
    });
    await gravarRascunho(tx, atual, tipo, pedido.revisao, null);
    const criticos = new Set(
      rascunho.itens.filter((i) => i.critico).map((i) => i.id),
    );
    await auditar(
      tx,
      atual,
      ip,
      "checklist.publicado",
      "checklist",
      undefined,
      {
        tipo,
        versao: nova,
        // O que deixou de ser conferido como crítico fica registrado.
        criticosRetirados: antes.itens
          .filter((i) => i.critico && !criticos.has(i.id))
          .map((i) => i.id),
      },
    );
    return nova;
  });
}
