import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import {
  auditar,
  exigirEmAlgumLugar,
  lerId,
  MUDOU,
  RECARREGUE,
  SEM_ESTE,
} from "./comum";
import { lerTipo, versao } from "./modelos";
import { abrirOuSomar } from "./ncs";
import { falhaDispensada, foto, inspecao, ronda } from "./schema";

// O que "espera você" numa ronda: a falha não crítica sem não-conformidade.

const ABRIR = "nao_conformidades.abrir" as const;

async function acharFalha(
  tx: Transacao,
  ator: Ator,
  inspecaoId: string,
  itemId: string,
) {
  const [achada] = await tx
    .select({ i: inspecao, tipo: ronda.tipo })
    .from(inspecao)
    .innerJoin(ronda, eq(ronda.id, inspecao.rondaId))
    .where(eq(inspecao.id, inspecaoId));
  const alcance =
    achada && (await alcanceDaEdificacao(ator, achada.i.edificacaoId, tx));
  if (!alcance) throw new RegraDeNegocio(SEM_ESTE);
  exigir(ator, ABRIR, alcance);
  const falha = achada.i.respostas.find(
    (r) => r.itemId === itemId && r.resposta === "nao_conforme",
  );
  if (!falha || achada.i.substituidaPor) throw new RegraDeNegocio(MUDOU);
  const lista = await versao(
    tx,
    lerTipo(achada.tipo),
    achada.i.checklistVersao,
  );
  const item = lista?.itens.find((i) => i.id === itemId);
  if (!item) throw new RegraDeNegocio(RECARREGUE);
  return { i: achada.i, falha, item };
}

function lerItem(valor: unknown) {
  if (typeof valor !== "string" || !valor || valor.length > 60) {
    throw new RegraDeNegocio(RECARREGUE);
  }
  return valor;
}

export function abrirDaInspecao(
  ator: Ator,
  pedido: { inspecaoId: unknown; itemId: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, ABRIR);
  const inspecaoId = lerId(pedido.inspecaoId);
  const itemId = lerItem(pedido.itemId);
  return naFila(ator, async (tx, atual) => {
    const { i, falha, item } = await acharFalha(tx, atual, inspecaoId, itemId);
    const nc = await abrirOuSomar(tx, atual, ip, {
      equipamentoId: i.equipamentoId,
      edificacaoId: i.edificacaoId,
      itemId,
      titulo: item.problema,
      gravidade: "media",
      observacao: falha.observacao ?? null,
      fotoIds: [],
      inspecaoId,
      rondaId: i.rondaId,
    });
    // As fotos já usadas na inspeção passam a ser também da não-conformidade,
    // para quem só vê não-conformidades conseguir abri-las.
    if (falha.fotoIds?.length) {
      await tx
        .update(foto)
        .set({ naoConformidadeId: nc.id })
        .where(inArray(foto.id, falha.fotoIds));
    }
    return nc;
  });
}

/** "Deixar só registrado". */
export function dispensarFalha(
  ator: Ator,
  pedido: { inspecaoId: unknown; itemId: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, ABRIR);
  const inspecaoId = lerId(pedido.inspecaoId);
  const itemId = lerItem(pedido.itemId);
  return naFila(ator, async (tx, atual) => {
    await acharFalha(tx, atual, inspecaoId, itemId);
    await tx
      .insert(falhaDispensada)
      .values({
        organizacaoId: atual.organizacaoId,
        inspecaoId,
        itemId,
        porUsuarioId: atual.usuarioId,
      })
      .onConflictDoNothing();
    await auditar(
      tx,
      atual,
      ip,
      "inspecao.falha_dispensada",
      "inspecao",
      inspecaoId,
      {
        itemId,
      },
    );
  });
}
