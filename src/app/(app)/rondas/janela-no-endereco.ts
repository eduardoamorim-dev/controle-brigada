"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { confirmarSaidaDaJanela } from "@/ui/segurar-saida";

// AS JANELAS DE RONDAS MORAM NO ENDEREÇO (`planejar=1`, `mudar=<id>`,
// `inspecao=<id>`, `distribuir=1`): a janela tem link, e quem lê o que ela
// mostra é a página, no servidor.
//
// Abrir empurra uma entrada no histórico. Fechar VOLTA a ela, em vez de
// empilhar outra igual à de trás: senão o Voltar do navegador passaria duas
// vezes pela mesma tela. Só quando não há essa entrada atrás (a pessoa chegou
// pelo link da janela, ou a janela gravou e a tela de trás ficou velha) é que
// fechar troca a entrada de agora pela tela sem a janela.
//
// DEPOIS DE GRAVAR vale o mesmo: se a tela para onde se vai já é a entrada de
// trás, volta-se a ela. Trocar a entrada da janela por outra igual à de trás
// deixava uma sobrando, e o primeiro "voltar" ficava na mesma tela. A tela de
// trás está velha, e quem pede ao servidor que releia é `useRenascer`.

/** O endereço com a janela que este navegador acabou de empurrar. */
let empurrado: string | null = null;

// QUEM ABRIU a janela empurrada (o "⋯" da linha), e o endereço dela. A janela
// do endereço nasce depois, quando o servidor responde, e por conta própria
// só sabe onde o foco estava nesse instante. Aberta por um item de menu, isso
// é uma corrida: o menu ainda está devolvendo o foco ao "⋯", e a janela às
// vezes pegava o item que ia sumir. Ao fechar, o foco caía no corpo da
// página. A tela que abre diz quem abriu; a janela pergunta aqui.
let origem: { endereco: string; de: HTMLElement } | null = null;

/**
 * O elemento que abriu a janela cujo endereço traz `trecho` (por exemplo
 * `mudar=<id>`), se ainda está na página. Quem chegou pelo link, ou abriu
 * outra janela depois, não tem: a `Dialogo` segue como sempre.
 */
export function quemAbriuAJanela(trecho: string): HTMLElement | null {
  if (!origem?.endereco.includes(trecho)) return null;
  return origem.de.isConnected ? origem.de : null;
}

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

// O aviso do navegador de que a entrada do histórico trocou (API de
// navegação): vale para o voltar, o avançar e para o endereço novo do app.
type TrocaDeEntrada = {
  addEventListener(tipo: "currententrychange", ouvinte: () => void): void;
  removeEventListener(tipo: "currententrychange", ouvinte: () => void): void;
};

/**
 * A JANELA FECHADA QUE É PEDIDA DE NOVO. Fechada, a janela sai da tela na
 * hora e o endereço acompanha logo depois; em geral a página a desmonta em
 * seguida. Mas quem toca de novo no botão que a abre (ou no avançar do
 * navegador) antes disso pega a mesma peça ainda montada, e fechada: o
 * endereço pedia a janela e nada abria até recarregar a página.
 *
 * Por isso a peça fechada ouve o endereço. Pedida de novo (o endereço volta
 * a trazer um dos `parametros`), nasce uma janela nova: a tela usa `vez`
 * como `key` da janela e não a desenha enquanto `relendo`. Se a anterior
 * gravou, a nova só aparece depois de o servidor reler: aberta antes,
 * mostraria o que havia antes de salvar.
 *
 * A janela avisa por `fechou(gravou)` ANTES de mexer no endereço.
 */
export function useRenascer(parametros: readonly string[]) {
  const router = useRouter();
  const [vez, setVez] = useState(0);
  const [relendo, reler] = useTransition();
  // Os nomes mudam a cada desenho; quem ouve o navegador usa os últimos.
  const nomes = useRef(parametros);
  nomes.current = parametros;
  // O que a janela fechada deixou: se gravou, e como parar de ouvir.
  const fechada = useRef<{ gravou: boolean; largar: () => void }>(undefined);
  const fechou = (gravou: boolean) => {
    fechada.current?.largar();
    const nav = (window as unknown as { navigation?: TrocaDeEntrada })
      .navigation;
    const aoTrocar = () => {
      // O primeiro aviso é o do próprio fechar, para a tela sem a janela.
      const busca = new URLSearchParams(window.location.search);
      if (!nomes.current.some((n) => busca.has(n))) return;
      largar();
      fechada.current = undefined;
      // O navegador avisa no instante em que o endereço muda, e o Next muda
      // o endereço no meio de um desenho do React (num `useInsertionEffect`),
      // onde não se pode mudar estado: o React acusa erro. A mudança espera
      // esse desenho terminar.
      queueMicrotask(() => {
        setVez((v) => v + 1);
        if (gravou) reler(() => router.refresh());
      });
    };
    const largar = () =>
      nav?.removeEventListener("currententrychange", aoTrocar);
    nav?.addEventListener("currententrychange", aoTrocar);
    fechada.current = { gravou, largar };
  };
  // O caminho comum: a página desmonta a janela fechada. Se ela gravou, a
  // tela de trás está velha e o servidor relê, mas só agora, com a janela já
  // fora da tela. Relendo antes, a janela não chegava a desmontar.
  useLayoutEffect(
    () => () => {
      fechada.current?.largar();
      if (fechada.current?.gravou) setTimeout(() => router.refresh());
    },
    [router],
  );
  return { vez, relendo, fechou };
}

export function useJanelaNoEndereco() {
  const router = useRouter();
  return {
    /** Para o `onClick` de um link que abre a janela. */
    anotar: (endereco: string) => {
      empurrado = endereco;
      origem = null;
    },
    /** `de` é quem abriu: o foco volta a ele quando a janela fechar. */
    abrir: (endereco: string, de?: HTMLElement | null) => {
      empurrado = endereco;
      origem = de ? { endereco, de } : null;
      router.push(endereco, { scroll: false });
    },
    /**
     * `fechado` é o endereço da mesma tela sem a janela. Com `gravou`, é o
     * endereço para onde se vai depois de gravar, que pode ser outra tela.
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
      // Só com a entrada de trás à vista e igual ao destino: `empurrado` diz
      // que há uma entrada atrás, não que ela é a tela para onde se vai.
      if (gravou && anterior() === fechado) {
        // A janela que gravou ainda tem campos mudados: sem o passe, a
        // `Dialogo` tomaria este passo pelo voltar da pessoa e perguntaria.
        confirmarSaidaDaJanela();
        window.history.back();
        return;
      }
      // Chegou pelo link da janela, o destino é outra tela, ou o navegador
      // não mostra o histórico: troca a entrada de agora.
      router.replace(fechado, { scroll: false });
    },
  };
}
