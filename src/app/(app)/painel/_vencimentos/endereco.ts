// O endereço da aba "Vencimentos" do Início: um leitor e um montador, e só
// eles. O leitor aceita os campos que a lista conhece e descarta o resto; o
// montador escreve cada valor escapado. Assim nada que veio no endereço
// volta para um link sem passar pelos dois.

import { ASSUNTOS, QUANDOS } from "@/modulos/alertas/regras";
import { ehId } from "@/modulos/comum/id";
import { TIPOS } from "@/modulos/equipamentos/regras";

export type BuscaNoEndereco = Record<string, string | string[] | undefined>;

const RESPOSTAS = ["problema", "justificativa"] as const;

/** Os filtros da lista: assunto, quando, tipo e lugar (unidade e prédio). */
export type PedidoDeAlertas = {
  assunto?: (typeof ASSUNTOS)[number];
  quando?: (typeof QUANDOS)[number];
  /** O corte de dentro de Respostas, que os links do Início usam. */
  resposta?: (typeof RESPOSTAS)[number];
  tipo?: (typeof TIPOS)[number];
  unidadeId?: string;
  edificacaoId?: string;
};

/** Valor fora da lista, id torto e campo desconhecido não passam. */
export function lerPedido(busca: BuscaNoEndereco): {
  pedido: PedidoDeAlertas;
  pagina: number;
} {
  const um = (nome: string) => {
    const v = busca[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const id = (nome: string) => {
    const v = um(nome);
    return ehId(v) ? v : undefined;
  };
  const assunto = ASSUNTOS.find((a) => a === um("assunto"));
  return {
    pedido: {
      assunto,
      quando: QUANDOS.find((q) => q === um("quando")),
      // Vale só dentro de Respostas: com outro assunto, esvaziaria a lista.
      resposta:
        assunto === "respostas"
          ? RESPOSTAS.find((r) => r === um("resposta"))
          : undefined,
      tipo: TIPOS.find((t) => t === um("tipo")),
      unidadeId: id("unidade"),
      edificacaoId: id("edificacao"),
    },
    // Teto folgado: número absurdo no endereço não vira consulta absurda.
    pagina: Math.min(
      10_000,
      Math.max(0, Math.trunc(Number(um("pagina")) || 0)),
    ),
  };
}

/** O endereço da aba, com os filtros e a página. */
export function naAbaVencimentos(pedido: PedidoDeAlertas = {}, pagina = 0) {
  const endereco = new URLSearchParams({ aba: "vencimentos" });
  const por = (nome: string, valor?: string) => {
    if (valor) endereco.set(nome, valor);
  };
  por("assunto", pedido.assunto);
  por("quando", pedido.quando);
  por("resposta", pedido.resposta);
  por("tipo", pedido.tipo);
  por("unidade", pedido.unidadeId);
  por("edificacao", pedido.edificacaoId);
  if (pagina > 0) endereco.set("pagina", String(pagina));
  return `/painel?${endereco}`;
}
