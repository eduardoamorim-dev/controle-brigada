import type { NoDaBrigada } from "@/modulos/organograma/consulta";

/** "1 pessoa", "3 pessoas". */
export const quantas = (n: number, uma: string, varias = `${uma}s`) =>
  `${n} ${n === 1 ? uma : varias}`;

/**
 * O nome do lugar na tela. O prédio leva a unidade junto: o nó da unidade pode
 * não vir (ninguém tem cargo na unidade toda), e o prédio ainda precisa dizer
 * de onde é.
 */
export function nomeDoLugar(
  no: Pick<NoDaBrigada, "tipo" | "nome" | "unidadeNome">,
) {
  if (no.tipo === "empresa") return "Empresa inteira";
  const nome = no.nome ?? "Lugar sem nome";
  return no.tipo === "edificacao" && no.unidadeNome
    ? `${no.unidadeNome} › ${nome}`
    : nome;
}

/** O endereço das pessoas de um lugar. Só ids: nada de nome no endereço. */
export function enderecoDoLugar(
  lugar: { unidadeId: string | null; edificacaoId: string | null },
  outros: { cargo?: string; busca?: string; pagina?: number } = {},
) {
  const q = new URLSearchParams();
  if (lugar.unidadeId) q.set("unidade", lugar.unidadeId);
  if (lugar.edificacaoId) q.set("edificacao", lugar.edificacaoId);
  if (outros.cargo) q.set("cargo", outros.cargo);
  if (outros.busca) q.set("busca", outros.busca);
  if (outros.pagina && outros.pagina > 1) {
    q.set("pagina", String(outros.pagina));
  }
  const busca = q.toString();
  return busca ? `/brigada/pessoas?${busca}` : "/brigada/pessoas";
}
