import { RELATORIOS, type Relatorio } from "@/modulos/relatorios/tipos";

// O endereço guarda só QUAL relatório está aberto na janela. Os filtros (o
// lugar, as datas) ficam fora dele, como sempre ficaram: endereço se copia, se
// guarda no histórico e vai para o registro do servidor.

const CHAVE = "relatorio";

type Busca = Record<string, string | string[] | undefined>;

/**
 * O que o endereço pede. `torto` é um `?relatorio=` que não é nenhum dos
 * relatórios: a página desvia para a lista, do mesmo jeito que faz quando a
 * pessoa não pode aquele relatório.
 */
export function lerRelatorioAberto(busca: Busca): {
  aberto: Relatorio | null;
  torto: boolean;
} {
  const valor = busca[CHAVE];
  if (valor === undefined) return { aberto: null, torto: false };
  const achado = RELATORIOS.find((r) => r === valor);
  return achado
    ? { aberto: achado, torto: false }
    : { aberto: null, torto: true };
}

export const enderecoDeRelatorios = (aberto: Relatorio | null = null) =>
  aberto ? `/relatorios?${CHAVE}=${aberto}` : "/relatorios";
