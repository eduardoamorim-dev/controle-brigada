import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { resumoDe } from "@/modulos/comum/resumo";
import { anotar } from "@/modulos/equipamentos/comum";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import {
  auditar,
  exigirEmAlgumLugar,
  lerId,
  lerTexto,
  MUDOU,
  quemPode,
  RECARREGUE,
  SEM_ESTE,
} from "./comum";
import { lerListaDeFotos, usarFotos } from "./fotos";
import { alvoNaRonda, JA_GRAVADA, pegarSeLivre } from "./inspecao";
import { abrirOuSomar } from "./ncs";
import {
  hojeDasRondas,
  MOTIVOS_SEM_ACESSO,
  type MotivoSemAcesso,
  rondaAberta,
} from "./regras";
import { inspecao, justificativa, ronda } from "./schema";

const INSPECIONAR = "rondas.inspecionar" as const;
const RESPONDER = "rondas.aceitar_justificativa" as const;

export function registrarSemAcesso(
  ator: Ator,
  pedido: {
    id: unknown;
    rondaId: unknown;
    equipamentoId: unknown;
    motivo: unknown;
    observacao?: unknown;
    fotoIds: unknown;
  },
  ip: string,
) {
  exigirEmAlgumLugar(ator, INSPECIONAR);
  const id = lerId(pedido.id);
  const rondaId = lerId(pedido.rondaId);
  const equipamentoId = lerId(pedido.equipamentoId);
  // `hasOwn` sozinho aceitaria uma lista de um item, que passaria por texto.
  if (
    typeof pedido.motivo !== "string" ||
    !Object.hasOwn(MOTIVOS_SEM_ACESSO, pedido.motivo)
  ) {
    throw new RegraDeNegocio("Escolha o motivo.", "motivo");
  }
  const motivo = pedido.motivo as MotivoSemAcesso;
  const observacao = lerTexto(pedido.observacao ?? "", {
    min: motivo === "outro" ? 3 : 0,
    max: 500,
    recado:
      motivo === "outro"
        ? "Conte o motivo."
        : "A observação tem até 500 letras.",
    campo: "observacao",
  });
  const fotoIds = lerListaDeFotos(pedido.fotoIds);
  if (fotoIds.length === 0) {
    throw new RegraDeNegocio("Tire uma foto do lugar.", "fotos");
  }
  const resumo = resumoDe("rondas:resumo-sem-acesso", [
    rondaId,
    equipamentoId,
    motivo,
    observacao,
    fotoIds,
  ]);

  return naFila(ator, async (tx, atual) => {
    const [antes] = await tx
      .select()
      .from(justificativa)
      .where(eq(justificativa.id, id));
    if (antes) {
      if (antes.porUsuarioId !== atual.usuarioId) {
        throw new RegraDeNegocio(RECARREGUE);
      }
      if (antes.resumo !== resumo)
        throw new RegraDeNegocio(JA_GRAVADA, "ja_gravada");
      return { id };
    }
    const { r, alvo, pavimento } = await alvoNaRonda(
      tx,
      atual,
      rondaId,
      equipamentoId,
    );
    const { rows } = await tx.execute(sql`
      select exists (select 1 from inspecao
                      where ronda_id = ${rondaId}
                        and equipamento_id = ${equipamentoId}
                        and substituida_por is null)
          or exists (select 1 from justificativa
                      where ronda_id = ${rondaId}
                        and equipamento_id = ${equipamentoId}
                        and situacao <> 'recusada') as ja`);
    if ((rows[0] as { ja: boolean }).ja) throw new RegraDeNegocio(MUDOU);
    await tx.insert(justificativa).values({
      id,
      organizacaoId: atual.organizacaoId,
      rondaId,
      equipamentoId,
      edificacaoId: alvo.edificacaoId,
      motivo,
      observacao: observacao || null,
      porUsuarioId: atual.usuarioId,
      resumo,
    });
    // Sumiu: além da justificativa, é um problema grave a resolver.
    const nc =
      motivo === "nao_encontrado"
        ? await abrirOuSomar(tx, atual, ip, {
            equipamentoId,
            edificacaoId: alvo.edificacaoId,
            itemId: "nao_encontrado",
            titulo: "Equipamento não encontrado",
            gravidade: "alta",
            observacao: observacao || null,
            fotoIds: [],
            rondaId,
          })
        : null;
    await usarFotos(tx, atual, equipamentoId, fotoIds, {
      justificativaId: id,
      naoConformidadeId: nc?.id,
    });
    await pegarSeLivre(tx, atual, r, pavimento.id, alvo.edificacaoId);
    await anotar(tx, atual, "sem_acesso", [
      { equipamentoId, dados: { motivo, justificativaId: id } },
    ]);
    await auditar(
      tx,
      atual,
      ip,
      "justificativa.registrada",
      "justificativa",
      id,
      {
        rondaId,
        equipamentoId,
        motivo,
      },
    );
    return { id };
  });
}

export function responderJustificativa(
  ator: Ator,
  pedido: { id: unknown; aceitar: boolean; recado?: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, RESPONDER);
  const id = lerId(pedido.id);
  const aceitar = pedido.aceitar === true;
  const recado = aceitar
    ? null
    : lerTexto(pedido.recado, {
        min: 3,
        max: 300,
        recado: "O que falta fazer?",
        campo: "recado",
      });
  return naFila(ator, async (tx, atual) => {
    const [j] = await tx
      .select()
      .from(justificativa)
      .where(eq(justificativa.id, id));
    const alcance = j && (await alcanceDaEdificacao(atual, j.edificacaoId, tx));
    if (!j || !alcance) throw new RegraDeNegocio(SEM_ESTE);
    exigir(atual, RESPONDER, alcance);
    if (j.situacao !== "pendente") throw new RegraDeNegocio(MUDOU);
    // Ronda fechada não muda mais, e quem foi inspecionado não espera nada.
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, j.rondaId));
    if (!r || !rondaAberta(r, hojeDasRondas())) {
      throw new RegraDeNegocio(
        "A ronda fechou e não muda mais.",
        "ronda_fechada",
      );
    }
    const [feita] = await tx
      .select({ id: inspecao.id })
      .from(inspecao)
      .where(
        and(
          eq(inspecao.rondaId, j.rondaId),
          eq(inspecao.equipamentoId, j.equipamentoId),
          isNull(inspecao.substituidaPor),
        ),
      );
    if (feita) {
      throw new RegraDeNegocio(
        "Este equipamento já foi inspecionado.",
        "ja_inspecionado",
      );
    }
    if (j.porUsuarioId === atual.usuarioId) {
      const outros = await quemPode(tx, atual, RESPONDER, j.edificacaoId);
      outros.delete(atual.membroId);
      if (outros.size > 0) {
        throw new RegraDeNegocio(
          "Outra pessoa precisa responder a esta justificativa.",
        );
      }
    }
    await tx
      .update(justificativa)
      .set({
        situacao: aceitar ? "aceita" : "recusada",
        respondidaPor: atual.usuarioId,
        respondidaEm: new Date(),
        recado,
      })
      .where(eq(justificativa.id, id));
    const acao = aceitar ? "justificativa_aceita" : "justificativa_recusada";
    await anotar(tx, atual, acao, [
      { equipamentoId: j.equipamentoId, dados: { justificativaId: id } },
    ]);
    await auditar(
      tx,
      atual,
      ip,
      aceitar ? "justificativa.aceita" : "justificativa.recusada",
      "justificativa",
      id,
    );
  });
}
