"use client";

import { useEffect } from "react";

/**
 * Quem anda pela página com Tab tem de ver onde está o foco. Duas telas têm
 * uma barra de ferramentas que prende abaixo da barra de cima (a chamada do
 * treinamento e, com linhas marcadas, a lista de equipamentos). Subindo com
 * Shift+Tab, o navegador rola o controle para o alto da tela, e ele parava
 * atrás dessa barra: Espaço ali marcava alguém que não se via.
 *
 * Por que não só uma folga de rolagem no estilo, como a que já existe para a
 * barra de cima (`scroll-padding-top`, em globals.css):
 * - a altura da barra presa não é fixa: vai de uma a quatro linhas conforme a
 *   letra e a largura, e o estilo não sabe medi-la;
 * - a folga de rolagem vale também para o toque: tocar numa linha meio
 *   coberta faria a página andar sob o dedo. Aqui só o teclado conta.
 *
 * Então, depois de o foco chegar por tecla, se o controle ficou atrás de uma
 * barra presa a página desce o que falta. Serve a qualquer barra marcada com
 * `data-ferramentas`. Fica na casca da área logada, uma vez só.
 */
export function FocoAVista() {
  useEffect(() => {
    // O último gesto foi tecla? Toque e clique desligam.
    let porTecla = false;
    const naTecla = () => {
      porTecla = true;
    };
    const noPonteiro = () => {
      porTecla = false;
    };
    const aoFocar = ({ target }: FocusEvent) => {
      if (!porTecla || !(target instanceof HTMLElement)) return;
      // No quadro seguinte: o navegador ainda vai rolar o controle para a
      // tela, e é a posição final que interessa.
      requestAnimationFrame(() => {
        if (document.activeElement !== target) return;
        const folga =
          Number.parseFloat(
            getComputedStyle(document.documentElement).fontSize,
          ) / 2;
        for (const barra of document.querySelectorAll<HTMLElement>(
          "[data-ferramentas]",
        )) {
          // Fora: o que está na própria barra, o que a contém (o "pular para
          // o conteúdo" põe o foco na página inteira) e a barra solta, que
          // está no fluxo e não cobre nada.
          if (
            barra.contains(target) ||
            target.contains(barra) ||
            getComputedStyle(barra).position !== "sticky"
          )
            continue;
          const b = barra.getBoundingClientRect();
          const a = target.getBoundingClientRect();
          // Tela escondida (o Next a guarda) não tem caixa e cai fora aqui.
          const cruza =
            b.height > 0 &&
            a.top < b.bottom &&
            a.bottom > b.top &&
            a.left < b.right &&
            a.right > b.left;
          if (!cruza) continue;
          // Cruzar não basta: uma janela aberta por cima da página também
          // cruza a barra, e está à vista. Vale o que a tela mostra num
          // ponto do controle dentro da faixa da barra.
          const x = Math.min(Math.max(a.left, b.left), innerWidth - 1) + 1;
          const y = Math.max(a.top, b.top) + 1;
          const atras = barra.contains(document.elementFromPoint(x, y));
          if (atras) window.scrollBy(0, a.top - b.bottom - folga);
        }
      });
    };
    document.addEventListener("keydown", naTecla, true);
    document.addEventListener("pointerdown", noPonteiro, true);
    document.addEventListener("focusin", aoFocar);
    return () => {
      document.removeEventListener("keydown", naTecla, true);
      document.removeEventListener("pointerdown", noPonteiro, true);
      document.removeEventListener("focusin", aoFocar);
    };
  }, []);
  return null;
}
