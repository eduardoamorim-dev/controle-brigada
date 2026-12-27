"use client";

import { useRouter } from "next/navigation";

// AS JANELAS DE RONDAS MORAM NO ENDEREÇO (`planejar=1`, `mudar=<id>`,
// `inspecao=<id>`, `distribuir=1`): a janela tem link, e quem lê o que ela
// mostra é a página, no servidor.
//
// Abrir empurra uma entrada no histórico. Fechar VOLTA a ela, em vez de
// empilhar outra igual à de trás: senão o Voltar do navegador passaria duas
// vezes pela mesma tela. Só quando não há essa entrada atrás (a pessoa chegou
// pelo link da janela, ou a janela gravou e a tela de trás ficou velha) é que
// fechar troca a entrada de agora pela tela sem a janela.

/** O endereço com a janela que este navegador acabou de empurrar. */
let empurrado: string | null = null;

const aqui = () => window.location.pathname + window.location.search;

/** A entrada de trás, onde o navegador deixa ver (API de navegação). */
function anterior(): string | null {
  const nav = (
    window as unknown as {
      navigation?: {
        currentEntry?: { index: number } | null;
        entries?: () => { url: string | null }[];
      };
    }
  ).navigation;
  const indice = nav?.currentEntry?.index;
  if (!nav?.entries || indice === undefined || indice < 1) return null;
  const url = nav.entries()[indice - 1]?.url;
  if (!url) return null;
  const lida = new URL(url);
  return lida.origin === window.location.origin
    ? lida.pathname + lida.search
    : null;
}

export function useJanelaNoEndereco() {
  const router = useRouter();
  return {
    /** Para o `onClick` de um link que abre a janela. */
    anotar: (endereco: string) => {
      empurrado = endereco;
    },
    abrir: (endereco: string) => {
      empurrado = endereco;
      router.push(endereco, { scroll: false });
    },
    /**
     * `fechado` é o endereço da mesma tela sem a janela. Com `gravou`, a tela
     * de trás está velha: troca-se a entrada, e o servidor relê.
     */
    fechar: (fechado: string, { gravou = false } = {}) => {
      const atras = empurrado === aqui() || anterior() === fechado;
      empurrado = null;
      if (atras && !gravou) {
        router.back();
        return;
      }
      // Sem conexão, trocar de endereço derruba a página: a janela já saiu
      // da tela, e o endereço se acerta na próxima navegação.
      if (!navigator.onLine) return;
      router.replace(fechado, { scroll: false });
    },
  };
}
