export type Lugares = {
  unidades: { id: string; nome: string }[];
  edificacoes: { id: string; nome: string; unidadeId: string }[];
};

/**
 * Unidade e prédio numa caixa só: o valor é "u:id" ou "e:id". O prédio leva o
 * nome da unidade na frente quando a pessoa a alcança.
 */
export function opcoesDeLugar({ unidades, edificacoes }: Lugares) {
  const nomeDa = new Map(unidades.map((u) => [u.id, u.nome]));
  return [
    ...unidades.map((u) => ({
      valor: `u:${u.id}`,
      rotulo: `Unidade ${u.nome}`,
    })),
    ...edificacoes.map((e) => ({
      valor: `e:${e.id}`,
      rotulo: [nomeDa.get(e.unidadeId), e.nome].filter(Boolean).join(" › "),
    })),
  ];
}

export function lerLugar(valor: string | undefined) {
  const [qual, id] = (valor ?? "").split(":");
  return {
    unidadeId: qual === "u" ? id : undefined,
    edificacaoId: qual === "e" ? id : undefined,
  };
}
