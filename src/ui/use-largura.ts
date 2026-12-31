import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** O que se vê em cada medida. */
export type Medida = {
  /** Largura e altura da janela. */
  janela: string;
  /** Espessura da barra de rolagem da página; 0 sem barra. */
  barra: number;
  /** Largura da caixa, em px, com a fração. */
  largura: number;
};

export const mesmaMedida = (a: Medida, b: Medida) =>
  a.janela === b.janela && a.barra === b.barra && a.largura === b.largura;

/**
 * O LAÇO COM A BARRA DE ROLAGEM. Numa página quase da altura da janela, a
 * forma mais larga da lista é também a mais alta: ela cria a barra, a barra
 * estreita a lista, a lista passa à forma estreita, a barra some, e tudo
 * recomeça, sem parar.
 *
 * O sinal dele: a medida voltou a ser a de duas vezes antes, e no meio só a
 * barra entrou ou saiu. Quem chama só guarda a anterior enquanto a tela ainda
 * não assentou, então uma ida e volta feita pela pessoa não conta. Devolve a
 * largura em que ficar (a menor das duas), ou `null` se não é o laço.
 */
export function larguraDoLaco(
  [antes, anterior]: Medida[],
  agora: Medida,
): number | null {
  if (!antes || !anterior) return null;
  const voltou =
    mesmaMedida(antes, agora) &&
    anterior.janela === agora.janela &&
    anterior.barra !== agora.barra &&
    anterior.largura !== agora.largura;
  return voltou ? Math.min(agora.largura, anterior.largura) : null;
}

/**
 * Parada no laço. `menor` é a largura pedida e `barra`, a espessura da barra
 * de rolagem; `em`, a medida assentada, que só existe depois de a tela
 * desenhar a parada.
 */
export type Parada = {
  janela: string;
  menor: number;
  barra: number;
  em?: Medida & { altura: number };
};

/**
 * Se a parada continua valendo. Antes de assentar, ela mesma faz a barra sumir
 * e a caixa ganhar a espessura dela, e isso não conta. Outra janela ou uma
 * largura fora dessa folga (o menu lateral) são de quem usa: sem soltar, a
 * lista ficaria estreita num espaço largo. O 1 px de sobra é o arredondamento
 * da barra com zoom.
 */
export function continuaParada(
  { janela, menor, barra, em }: Parada,
  agora: Medida,
  altura: number,
) {
  if (em) return mesmaMedida(em, agora) && em.altura === altura;
  return (
    janela === agora.janela &&
    agora.largura >= menor - 1 &&
    agora.largura <= menor + barra + 1
  );
}

/** Dois quadros: entre um e outro o navegador já mediu o que mudou. */
const depoisDeDesenhar = (fazer: () => void) =>
  requestAnimationFrame(() => requestAnimationFrame(fazer));

/**
 * A largura de dentro da borda, com a fração. O `clientWidth` arredonda e o
 * CSS não: a meio pixel de um corte, a lista nascia de um jeito e mudava.
 */
function larguraDe(caixa: Element) {
  const estilo = getComputedStyle(caixa);
  const bordas =
    Number.parseFloat(estilo.borderLeftWidth) +
    Number.parseFloat(estilo.borderRightWidth);
  return Number.parseFloat(estilo.width) - bordas;
}

/**
 * A largura de uma caixa, em rem, e a referência para pôr nela. Serve para a
 * lista decidir o próprio desenho (tabela, tabela com menos colunas ou as
 * linhas do celular) pela largura DELA, e não pela da tela: o menu lateral
 * muda uma sem mudar a outra. Em rem para acompanhar a letra do navegador,
 * como os cortes do CSS. Antes de medir (no servidor), `null`.
 *
 * A medida sai na própria montagem, antes de o navegador pintar: a tela não
 * pisca com o desenho errado.
 *
 * Se a largura entra no laço da barra de rolagem (`larguraDoLaco`), ela fica
 * na menor das duas, até mudar a janela, a largura ou a altura da caixa.
 */
export function useLargura<T extends HTMLElement = HTMLDivElement>() {
  const [largura, setLargura] = useState<number | null>(null);
  /** A largura que já está na tela, e o que fazer quando a pedida chegar. */
  const naTela = useRef<number | null>(null);
  const espera = useRef<{ valor: number; fazer: () => void } | null>(null);
  // Os quadros contam a partir do desenho do React, e não do pedido: num
  // aparelho lento o desenho demora, e o laço passaria despercebido.
  useLayoutEffect(() => {
    naTela.current = largura;
    const pedida = espera.current;
    if (pedida?.valor !== largura) return;
    espera.current = null;
    depoisDeDesenhar(pedida.fazer);
  }, [largura]);
  const medir = useCallback((caixa: T | null) => {
    if (!caixa) return;
    /** As últimas medidas, só enquanto a tela não assenta. */
    let ultimas: Medida[] = [];
    let parada: Parada | null = null;
    let vez = 0;
    let primeira = true;

    const ler = (): Medida => ({
      janela: `${innerWidth}x${innerHeight}`,
      barra: innerWidth - document.documentElement.clientWidth,
      largura: larguraDe(caixa),
    });
    /** Pede a largura e chama `assentou` depois que a tela a desenhou. */
    const usar = (px: number, assentou: () => void) => {
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const valor = px / rem;
      setLargura(valor);
      // A mesma da tela não é desenhada de novo.
      if (valor === naTela.current) {
        espera.current = null;
        depoisDeDesenhar(assentou);
      } else {
        espera.current = { valor, fazer: assentou };
      }
    };
    const ver = () => {
      // Zero é a página guardada escondida pelo Next: fica como estava.
      if (!caixa.clientWidth) return;
      const agora = ler();
      if (parada) {
        if (continuaParada(parada, agora, caixa.offsetHeight)) return;
        parada = null;
        ultimas = [];
      }
      const anterior = ultimas.at(-1);
      if (anterior && mesmaMedida(anterior, agora)) return;
      let parar = larguraDoLaco(ultimas, agora);
      // Barra sem nada para rolar, já na primeira medida: é o mesmo laço,
      // visto na página que o CSS desenhou antes de o React chegar.
      const raiz = document.documentElement;
      if (primeira && agora.barra && raiz.scrollHeight <= raiz.clientHeight) {
        parar = agora.largura;
      }
      primeira = false;
      const esta = ++vez;
      if (parar !== null) {
        const nova: Parada = {
          janela: agora.janela,
          menor: parar,
          barra: Math.max(agora.barra, anterior?.barra ?? 0),
        };
        parada = nova;
        usar(parar, () => {
          // Confere antes de assentar: num mesmo quadro, este passo roda
          // antes do ResizeObserver e gravaria a largura nova como a parada.
          ver();
          if (parada === nova) {
            nova.em = { ...ler(), altura: caixa.offsetHeight };
          }
        });
        return;
      }
      ultimas = [...ultimas.slice(-1), agora];
      usar(agora.largura, () => {
        if (esta === vez) ultimas = ultimas.slice(-1);
      });
    };
    ver();
    const observador = new ResizeObserver(ver);
    observador.observe(caixa);
    // Só a altura da janela não muda o tamanho da caixa.
    window.addEventListener("resize", ver);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", ver);
    };
  }, []);
  return [largura, medir] as const;
}
