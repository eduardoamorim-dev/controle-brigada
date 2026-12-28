import { useCallback, useState } from "react";

/**
 * A largura de uma caixa, em rem, e a referência para pôr nela. Serve para a
 * lista decidir o próprio desenho (tabela, tabela com menos colunas ou as
 * linhas do celular) pela largura DELA, e não pela da tela: o menu lateral
 * muda uma sem mudar a outra. Em rem para acompanhar a letra do navegador,
 * como os cortes do CSS. Antes de medir (no servidor), `null`.
 *
 * A medida sai na própria montagem, antes de o navegador pintar: a tela não
 * pisca com o desenho errado.
 */
export function useLargura<T extends HTMLElement = HTMLDivElement>() {
  const [largura, setLargura] = useState<number | null>(null);
  const medir = useCallback((caixa: T | null) => {
    if (!caixa) return;
    const ver = () => {
      // Zero é a página guardada escondida pelo Next: fica como estava.
      if (!caixa.clientWidth) return;
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      setLargura(caixa.clientWidth / rem);
    };
    ver();
    const observador = new ResizeObserver(ver);
    observador.observe(caixa);
    return () => observador.disconnect();
  }, []);
  return [largura, medir] as const;
}
