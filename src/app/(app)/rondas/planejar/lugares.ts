import { resumoPorTipo } from "@/modulos/equipamentos/consulta";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { type Ator, pode } from "@/modulos/organizacoes/pode";

/** Quantos equipamentos de cada tipo entrariam na ronda. */
export type Contagem = Record<string, number>;

export type UnidadeParaPlanejar = {
  id: string;
  nome: string;
  total: Contagem;
  edificacoes: { id: string; nome: string; total: Contagem }[];
};

/**
 * Planejar vale na unidade toda ou na empresa: quem planeja só num prédio não
 * tem unidade aqui. A página e o botão que leva a ela perguntam a mesma coisa.
 */
export function ondePlanejo<U extends { id: string }>(
  ator: Ator,
  unidades: U[],
): U[] {
  return unidades.filter((u) =>
    pode(ator, "rondas.planejar", { unidadeId: u.id }),
  );
}

/** As unidades em que a pessoa planeja, com o que há em cada prédio. */
export async function lugaresParaPlanejar(
  ator: Ator,
): Promise<UnidadeParaPlanejar[]> {
  const unidades = ondePlanejo(ator, await estruturaDaEmpresa(ator));
  const contar = async (filtro: {
    unidadeId?: string;
    edificacaoId?: string;
  }) =>
    Object.fromEntries(
      (await resumoPorTipo(ator, filtro)).map((r) => [r.tipo, r.emUso]),
    );
  return Promise.all(
    unidades.map(async (u) => ({
      id: u.id,
      nome: u.nome,
      total: await contar({ unidadeId: u.id }),
      edificacoes: await Promise.all(
        u.edificacoes.map(async (e) => ({
          id: e.id,
          nome: e.nome,
          total: await contar({ edificacaoId: e.id }),
        })),
      ),
    })),
  );
}
