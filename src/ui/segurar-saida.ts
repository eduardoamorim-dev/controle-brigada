"use client";

// Um formulário com dado digitado segura TODA saída da tela num lugar só: os
// links da casca (menu, barra de baixo, sino, caminho, marca, conta) e os da
// própria tela. Quem sai sem ser por link (Sair da conta, Ler QR) passa por
// `aoSairDaTela`.

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

type Guarda = (ir: () => void) => void;

let guarda: Guarda | undefined;

// A gaveta leva este tempo para sair e devolver o foco.
const ESPERA_DO_FECHO = 350;

/** Faz o que sai da tela, ou pergunta antes, se há o que perder. */
export function aoSairDaTela(ir: () => void) {
  if (guarda) guarda(ir);
  else ir();
}

/**
 * Com `sujo`, `perguntar` recebe o que fazer se a pessoa confirmar a saída. A
 * janela é da tela, com o texto dela.
 */
export function useSegurarSaida(sujo: boolean, perguntar: Guarda) {
  const router = useRouter();
  // A função muda a cada desenho; quem ouve o clique usa a última.
  const ultima = useRef(perguntar);
  ultima.current = perguntar;

  useEffect(() => {
    if (!sujo) return;
    // Pedida de dentro de um menu ou da gaveta: eles se fecham antes, e a
    // pergunta só abre quando o foco já voltou a quem os abriu. É para lá que
    // ele volta se a pessoa desistir.
    const minha: Guarda = (ir) => {
      const aberto = document.querySelector(
        "[role=menu][data-state=open], [role=dialog][data-state=open]",
      );
      if (!aberto) return ultima.current(ir);
      // Com o clique já impedido, o menu não se fecha sozinho: o Esc fecha.
      if (aberto.getAttribute("role") === "menu") {
        aberto.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      }
      setTimeout(() => ultima.current(ir), ESPERA_DO_FECHO);
    };
    guarda = minha;
    const aoClicar = (e: MouseEvent) => {
      // Abrir em outra aba ou janela não tira ninguém daqui.
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
        return;
      }
      const link = (e.target as Element).closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target === "_blank" || link.hasAttribute("download")) return;
      // "#conteudo" e afins andam dentro da própria página.
      if (link.getAttribute("href")?.startsWith("#")) return;
      const para = new URL(link.href);
      if (para.origin !== window.location.origin) return;
      if (
        para.pathname === window.location.pathname &&
        para.search === window.location.search
      ) {
        return;
      }
      // Só impede a navegação: o resto do toque segue (a gaveta se fecha), e
      // o Link do Next não anda com o clique já impedido.
      e.preventDefault();
      minha(() => router.push(para.pathname + para.search + para.hash));
    };
    document.addEventListener("click", aoClicar, true);
    return () => {
      document.removeEventListener("click", aoClicar, true);
      if (guarda === minha) guarda = undefined;
    };
  }, [sujo, router]);
}
