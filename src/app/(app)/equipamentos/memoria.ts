// O que passa do cadastro para a lista. Só na memória do navegador.

import type { LocalEscolhido } from "../escolher-local";

export type Repetir = {
  tipo: string;
  local: LocalEscolhido;
  valores: Record<string, string>;
};

let novos = new Set<string>();
let repetir: Repetir | undefined;

// Com cacheComponents a página volta escondida do jeito que estava: quem usa
// lê aqui em um efeito de layout, que roda a cada vez que ela aparece. Ler não
// apaga na hora, porque a tela pode ser montada de novo logo em seguida: quem
// lê agenda o esquecimento e o cancela se desmontar antes.

/** Os recém-criados: acesos e no alto até a lista ser mostrada. */
export const marcarNovos = (ids: string[]) => {
  novos = new Set(ids);
};
export const lerNovos = () => novos;
export const esquecerNovos = () => {
  novos = new Set();
};

/** "Adicionar outros": o mesmo local e os mesmos dados, datas vazias. */
export const guardarRepeticao = (r: Repetir) => {
  repetir = r;
};
export const lerRepeticao = (tipo: string) =>
  repetir?.tipo === tipo ? repetir : undefined;
export const esquecerRepeticao = () => {
  repetir = undefined;
};
