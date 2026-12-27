// Contas sobre a árvore de locais, sem tela e sem servidor.
import type { NoEdificacao, NoLocal } from "@/modulos/estrutura/consulta";

export const NIVEIS = 5;

export const TIPOS = [
  { valor: "setor", rotulo: "Setor" },
  { valor: "area", rotulo: "Área" },
  { valor: "pavimento", rotulo: "Pavimento" },
] as const;

export const rotuloDoTipo = (tipo: NoLocal["tipo"]) =>
  TIPOS.find((t) => t.valor === tipo)?.rotulo ?? tipo;

export const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

export const vivos = (lista: NoLocal[]) => lista.filter((l) => !l.arquivado);

/** Quantos locais à vista há dentro, em todos os níveis. */
export const contarDentro = (lista: NoLocal[]): number =>
  vivos(lista).reduce((n, l) => n + 1 + contarDentro(l.filhos), 0);

export function resumo({ pavimentos, setoresEAreas }: NoEdificacao["totais"]) {
  const partes = [
    pavimentos && plural(pavimentos, "pavimento", "pavimentos"),
    setoresEAreas && plural(setoresEAreas, "setor ou área", "setores e áreas"),
  ].filter(Boolean);
  return partes.join(", ") || "Nenhum local ainda";
}

export type Lugar = {
  no: NoLocal;
  paiId: string | null;
  /** 1 é o que está direto na edificação. */
  nivel: number;
  /** "Térreo › Almoxarifado". */
  caminho: string;
};

/** Os locais à vista, na ordem da tela, cada um com o caminho até ele. */
export function lugares(
  lista: NoLocal[],
  paiId: string | null = null,
  nivel = 1,
  acima = "",
): Lugar[] {
  return vivos(lista).flatMap((no) => {
    const caminho = acima ? `${acima} › ${no.nome}` : no.nome;
    return [
      { no, paiId, nivel, caminho },
      ...lugares(no.filhos, no.id, nivel + 1, caminho),
    ];
  });
}

/** Quantos níveis há abaixo do local. */
const altura = (no: NoLocal): number =>
  Math.max(0, ...vivos(no.filhos).map((f) => 1 + altura(f)));

/**
 * Para onde dá para mover: fora o lugar atual, ele mesmo, o que está dentro
 * dele e onde passaria de cinco níveis. `id` vazio é direto na edificação.
 */
export function destinos(locais: NoLocal[], alvo: Lugar) {
  const dentro = new Set(lugares([alvo.no]).map((l) => l.no.id));
  const opcoes = lugares(locais)
    .filter(
      (l) =>
        !dentro.has(l.no.id) &&
        l.no.id !== alvo.paiId &&
        l.nivel + 1 + altura(alvo.no) <= NIVEIS,
    )
    .map((l) => ({ id: l.no.id, rotulo: l.caminho }));
  return alvo.paiId
    ? [{ id: "", rotulo: "Direto na edificação" }, ...opcoes]
    : opcoes;
}
