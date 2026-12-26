import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import {
  type PrazosDoPredio,
  prazosPorEdificacao,
  vencimentosPorMes,
} from "@/modulos/equipamentos/consulta";
import {
  type Data,
  hojeEmBrasilia,
  somarDias,
} from "@/modulos/equipamentos/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { alcanceDaLinha } from "@/modulos/organizacoes/servico";
import { veEm } from "@/modulos/regularizacao/comum";
import {
  type PredioNaRegularizacao,
  regularizacaoDosPredios,
} from "@/modulos/regularizacao/consulta";
import { mesDe, somarAoMes } from "@/modulos/rondas/regras";

// Os blocos do Início que não são alerta: "Por prédio" e "Próximos meses". Só
// leitura. Cada um corta pelo que a pessoa já vê hoje: equipamento por
// `equipamentos.ver` no prédio, regularização por quem vê os documentos dele.

const ZERADO: PrazosDoPredio = {
  total: 0,
  vencido: 0,
  breve: 0,
  sem_data: 0,
  em_dia: 0,
  sem_prazo: 0,
};

export type PredioNoInicio = {
  id: string;
  nome: string;
  unidade: { id: string; nome: string };
  /**
   * Null: a pessoa não vê a regularização deste prédio. Não é "sem documento".
   */
  regularizacao: Pick<PredioNaRegularizacao, "situacao" | "documento"> | null;
  /**
   * Null: a pessoa não vê os equipamentos deste prédio. Não é zero. Os grupos
   * não se sobrepõem e somam `total` (um equipamento com um prazo vencido e
   * outro a vencer conta só em `vencido`); por isso `breve` pode ser menor que
   * o "a vencer" do alto do Painel, que conta todo equipamento com prazo perto.
   */
  equipamentos: PrazosDoPredio | null;
};

/**
 * Uma linha por prédio em uso em que a pessoa vê equipamentos OU a
 * regularização, na ordem da empresa. Prédio e unidade arquivados não vêm.
 */
export async function porPredio(
  ator: Ator,
  { unidadeId }: { unidadeId?: string } = {},
  hoje: Data = hojeEmBrasilia(),
): Promise<PredioNoInicio[]> {
  const daUnidade = ehId(unidadeId) ? unidadeId : undefined;
  return comContexto(contextoDe(ator), async (tx) => {
    const predios = await tx
      .select({ e: edificacao, u: unidade })
      .from(edificacao)
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .where(
        and(
          isNull(edificacao.arquivadoEm),
          isNull(unidade.arquivadoEm),
          daUnidade ? eq(unidade.id, daUnidade) : undefined,
        ),
      )
      .orderBy(unidade.ordem, unidade.nome, edificacao.ordem, edificacao.nome);
    const regularizacao = new Map(
      (
        await regularizacaoDosPredios(
          tx,
          ator,
          daUnidade ? eq(unidade.id, daUnidade) : undefined,
          hoje,
        )
      ).map((p) => [p.id, p]),
    );
    const prazos = await prazosPorEdificacao(
      tx,
      ator,
      { unidadeId: daUnidade },
      hoje,
    );
    return predios.flatMap(({ e, u }) => {
      const ali = { unidadeId: u.id, edificacaoId: e.id };
      // A linha veio do banco: a unidade do prédio é a de verdade.
      const veEquipamentos = pode(ator, "equipamentos.ver", alcanceDaLinha(e));
      // A leitura de cima já cortou por quem vê; a conta aqui é a mesma, e as
      // duas têm de concordar para a linha sair.
      const dele = veEm(ator, ali) ? regularizacao.get(e.id) : undefined;
      if (!veEquipamentos && !dele) return [];
      return [
        {
          id: e.id,
          nome: e.nome,
          unidade: { id: u.id, nome: u.nome },
          regularizacao: dele
            ? { situacao: dele.situacao, documento: dele.documento }
            : null,
          equipamentos: veEquipamentos ? (prazos.get(e.id) ?? ZERADO) : null,
        },
      ];
    });
  });
}

/** Quantos meses o bloco mostra, e o teto do que se pode pedir. */
export const MESES_DO_INICIO = 6;
const TETO_DE_MESES = 12;

/**
 * "Próximos meses": quantos prazos vencem em cada mês (um equipamento com
 * dois prazos no mês conta dois).
 * Começa no mês corrente, que conta só de HOJE em diante (o que já passou é
 * "vencido", outro número), e vem sempre com `meses` linhas, a zero onde não
 * há nada. Só prazo de equipamento, com o corte de `equipamentos.ver`:
 * documento, certificado e não-conformidade não entram. Null: a pessoa não vê
 * equipamentos em lugar nenhum (não é zero).
 */
export async function proximosMeses(
  ator: Ator,
  {
    unidadeId,
    meses = MESES_DO_INICIO,
  }: { unidadeId?: string; meses?: number } = {},
  hoje: Data = hojeEmBrasilia(),
): Promise<{ mes: string; prazos: number }[] | null> {
  if (!pode(ator, "equipamentos.ver")) return null;
  const quantos = Math.min(
    Math.max(1, Math.trunc(meses) || MESES_DO_INICIO),
    TETO_DE_MESES,
  );
  const primeiro = mesDe(hoje);
  const ate = somarDias(`${somarAoMes(primeiro, quantos)}-01`, -1);
  const porMes = await comContexto(contextoDe(ator), (tx) =>
    vencimentosPorMes(
      tx,
      ator,
      { unidadeId: ehId(unidadeId) ? unidadeId : undefined },
      hoje,
      ate,
    ),
  );
  return Array.from({ length: quantos }, (_, i) => {
    const mes = somarAoMes(primeiro, i);
    return { mes, prazos: porMes.get(mes) ?? 0 };
  });
}
