import "server-only";
import { eq } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
import {
  type PrazosDoPredio,
  prazosPorEdificacao,
} from "@/modulos/equipamentos/consulta";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import {
  arvoreDaEdificacao,
  type NoEdificacao,
  type NoUnidade,
} from "@/modulos/estrutura/consulta";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao } from "@/modulos/organizacoes/schema";
import { alcanceDaLinha } from "@/modulos/organizacoes/servico";
import { gereEm, veEm } from "@/modulos/regularizacao/comum";
import {
  type PredioNaRegularizacao,
  regularizacaoDosPredios,
} from "@/modulos/regularizacao/consulta";
import { ABAS_DA_FICHA, type AbaDaFicha } from "./endereco";

// A ficha de um prédio numa chamada: a árvore, o que a pessoa pode ali e os
// dois resumos da Visão geral. Nada aqui é regra nova: junta o que
// `arvoreDaEdificacao` (estrutura), `regularizacaoDosPredios` (regularização)
// e `prazosPorEdificacao` (equipamentos) já decidem, cada uma com o seu corte.

const SEM_EQUIPAMENTO: PrazosDoPredio = {
  total: 0,
  vencido: 0,
  breve: 0,
  sem_data: 0,
  em_dia: 0,
  sem_prazo: 0,
};

export type FichaDoPredio = {
  /** Confira `arquivado` nos dois: a ficha arquivada abre só para leitura. */
  unidade: NoUnidade;
  /** Com os locais em árvore. */
  edificacao: NoEdificacao;
  pode: {
    /** Renomear, arquivar e tudo o que é local (`empresa.estrutura` ali). */
    editar: boolean;
    verRegularizacao: boolean;
    /** Registrar, editar e arquivar documentos e processos deste prédio. */
    gerirRegularizacao: boolean;
    verEquipamentos: boolean;
  };
  /** As abas que a pessoa vê nesta ficha, na ordem da tela. */
  abas: AbaDaFicha[];
  /**
   * A situação quanto ao AVCB ou CLCB e o documento em vigor. Vem também para
   * prédio arquivado. Null: a pessoa não vê a regularização deste prédio; não é
   * "sem documento".
   */
  regularizacao: Pick<PredioNaRegularizacao, "situacao" | "documento"> | null;
  /**
   * O prédio foi dispensado de AVCB (para "Voltar a exigir"). Não é o mesmo
   * que a situação "dispensado": dispensado com documento em vigor mostra a
   * situação do documento. Null: a pessoa não vê a regularização daqui.
   */
  dispensado: boolean | null;
  /** Null: a pessoa não vê os equipamentos deste prédio. Não é zero. */
  equipamentos: PrazosDoPredio | null;
};

/**
 * A ficha, ou null: id torto, prédio que não existe, de outra empresa ou fora
 * do alcance da pessoa, tudo igual. O arquivado vem só para quem edita ali
 * (regra de `arvoreDaEdificacao`), com os locais arquivados junto.
 */
export async function fichaDoPredio(
  ator: Ator,
  edificacaoId: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<FichaDoPredio | null> {
  const achada = await arvoreDaEdificacao(ator, edificacaoId, {
    arquivados: true,
  });
  if (!achada) return null;
  const { unidade: u, edificacao: e } = achada;
  const ali = { unidadeId: u.id, edificacaoId: e.id };
  const verRegularizacao = veEm(ator, ali);

  const lido = await comContexto(contextoDe(ator), async (tx) => {
    const [linha] = await tx
      .select()
      .from(edificacao)
      .where(eq(edificacao.id, e.id));
    // Arquivada ou apagada entre as duas leituras.
    if (!linha) return null;
    // A linha veio do banco: a unidade do prédio é a de verdade.
    const verEquipamentos = pode(
      ator,
      "equipamentos.ver",
      alcanceDaLinha(linha),
    );
    const [dele] = verRegularizacao
      ? await regularizacaoDosPredios(tx, ator, eq(edificacao.id, e.id), hoje, {
          arquivados: true,
        })
      : [];
    const prazos = verEquipamentos
      ? ((await prazosPorEdificacao(tx, ator, { unidadeId: u.id }, hoje)).get(
          e.id,
        ) ?? SEM_EQUIPAMENTO)
      : null;
    return {
      verEquipamentos,
      regularizacao: dele
        ? { situacao: dele.situacao, documento: dele.documento }
        : null,
      // Só para quem a leitura de cima também deixou ver.
      dispensado: dele ? linha.avcbDispensadoEm !== null : null,
      prazos,
    };
  });
  if (!lido) return null;

  const ve: Record<AbaDaFicha, boolean> = {
    geral: true,
    documentos: lido.regularizacao !== null,
    processos: lido.regularizacao !== null,
    exigencias: lido.regularizacao !== null,
    vistorias: lido.regularizacao !== null,
    equipamentos: lido.verEquipamentos,
    locais: true,
  };
  return {
    unidade: u,
    edificacao: e,
    pode: {
      editar: e.podeEditar,
      verRegularizacao: lido.regularizacao !== null,
      gerirRegularizacao: lido.regularizacao !== null && gereEm(ator, ali),
      verEquipamentos: lido.verEquipamentos,
    },
    abas: ABAS_DA_FICHA.filter((aba) => ve[aba]),
    regularizacao: lido.regularizacao,
    dispensado: lido.dispensado,
    equipamentos: lido.prazos,
  };
}
