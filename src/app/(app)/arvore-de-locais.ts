// A árvore de locais vista como lista, para desenhar e andar com o teclado.

import type { NoLocal } from "@/modulos/estrutura/consulta";

export type LinhaDaArvore = {
  no: NoLocal;
  nivel: number;
  paiId: string | null;
  posicao: number;
  irmaos: number;
  temFilhos: boolean;
  aberto: boolean;
};

/** `abertos` null: tudo aberto, como na busca. */
export function linhasVisiveis(
  locais: NoLocal[],
  abertos: Set<string> | null,
  nivel = 1,
  paiId: string | null = null,
): LinhaDaArvore[] {
  return locais.flatMap((no, i) => {
    const temFilhos = no.filhos.length > 0;
    const aberto = temFilhos && (abertos === null || abertos.has(no.id));
    return [
      {
        no,
        nivel,
        paiId,
        posicao: i + 1,
        irmaos: locais.length,
        temFilhos,
        aberto,
      },
      ...(aberto ? linhasVisiveis(no.filhos, abertos, nivel + 1, no.id) : []),
    ];
  });
}

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

/** Quem tem o nome, e os de cima deles. */
export function filtrarArvore(locais: NoLocal[], busca: string): NoLocal[] {
  const alvo = semAcento(busca.trim());
  return locais.flatMap((no) => {
    const filhos = filtrarArvore(no.filhos, busca);
    return filhos.length > 0 || semAcento(no.nome).includes(alvo)
      ? [{ ...no, filhos }]
      : [];
  });
}

/** Do primeiro nível até o local. Vazio se ele não está na árvore. */
export function trilha(locais: NoLocal[], id: string | undefined): NoLocal[] {
  for (const no of locais) {
    if (no.id === id) return [no];
    const abaixo = trilha(no.filhos, id);
    if (abaixo.length > 0) return [no, ...abaixo];
  }
  return [];
}
