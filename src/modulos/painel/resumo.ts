import "server-only";
import { comContexto } from "@/db/cliente";
import { levantar } from "@/modulos/alertas/consulta";
import { rondasAbertas } from "@/modulos/alertas/dados";
import { faltaPorPavimento } from "@/modulos/alertas/falta";
import { DIAS_DO_FIM_DO_MES } from "@/modulos/alertas/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { alcancesDasEdificacoes } from "@/modulos/organizacoes/servico";
import { hojeDasRondas } from "@/modulos/rondas/regras";

// O gancho do resumo por e-mail: o que continua aberto para uma pessoa. NADA
// daqui envia e-mail (o envio é da fase 2). Só números: nem código, nem lugar,
// nem nome.

/**
 * Diferente da tela, que mostra o que a pessoa vê, o resumo conta o que ela
 * pode resolver. Quem só consulta, como o Auditor, recebe tudo zerado.
 */
export async function numerosDoResumo(ator: Ator) {
  const tudo = await levantar(ator, {});
  const { alcances, falta } = await comContexto(
    contextoDe(ator),
    async (tx) => ({
      alcances: await alcancesDasEdificacoes(ator, tx),
      falta: await faltaPorPavimento(
        tx,
        ator,
        await rondasAbertas(tx, hojeDasRondas()),
      ),
    }),
  );
  const posso = (id: string, p: Permissao) => {
    const alcance = alcances.get(id);
    return Boolean(alcance && pode(ator, p, alcance));
  };
  const numeros = {
    prazosVencidos: 0,
    prazosVencendo: 0,
    itensCriticos: 0,
    ncsForaDoPrazo: 0,
    justificativas: 0,
    /** Só das rondas que a pessoa distribui ou planeja. */
    rondasFechandoComFalta: 0,
    /** Dos pavimentos dela, na última semana do mês. */
    meusEquipamentosFaltando: 0,
  };
  let ultimaSemana = false;
  for (const a of tudo) {
    if (a.linha === "prazo") {
      if (!posso(a.edificacaoId, "equipamentos.editar")) continue;
      if (a.vencido) numeros.prazosVencidos += 1;
      if (a.breve) numeros.prazosVencendo += 1;
    } else if (a.linha === "nc") {
      const trata = posso(a.edificacaoId, "nao_conformidades.tratar");
      if (a.gravidade === "alta" && trata) numeros.itensCriticos += 1;
      if (a.foraDoPrazo && (trata || a.responsavelId === ator.membroId)) {
        numeros.ncsForaDoPrazo += 1;
      }
    } else if (a.linha === "justificativa") {
      numeros.justificativas += 1;
    } else if (a.linha === "ronda") {
      ultimaSemana ||= a.diasParaFechar <= DIAS_DO_FIM_DO_MES;
      // Pelo prédio: quem distribui um só também recebe.
      if (
        a.diasParaFechar <= DIAS_DO_FIM_DO_MES &&
        falta.some((p) => p.rondaId === a.rondaId && p.organiza && p.faltam > 0)
      ) {
        numeros.rondasFechandoComFalta += 1;
      }
    }
  }
  if (ultimaSemana) {
    numeros.meusEquipamentosFaltando = falta
      .filter((p) => p.meu)
      .reduce((soma, p) => soma + p.faltam, 0);
  }
  return numeros;
}
