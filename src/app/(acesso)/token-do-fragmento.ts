"use client";

import { useEffect, useState } from "react";

/**
 * O token vem no fragmento (#) do link, que só o navegador enxerga. Ele fica
 * apenas na memória desta tela e sai da barra de endereço assim que é lido.
 * `undefined`: ainda não leu. Texto vazio: o link veio sem token.
 */
export function useTokenDoFragmento(): string | undefined {
  const [token, setToken] = useState<string>();

  useEffect(() => {
    function ler() {
      const lido = window.location.hash.slice(1);
      if (!lido) {
        // Não apaga um token já lido: o efeito pode rodar de novo.
        setToken((atual) => atual ?? "");
        return;
      }
      setToken(lido);
      // Um instante depois: o roteador do Next precisa estar pronto para
      // saber da troca, senão ele devolve o fragmento à barra de endereço.
      setTimeout(() => {
        window.history.replaceState(null, "", window.location.pathname);
      }, 0);
    }

    ler();
    // Outro link colado na mesma aba só muda o fragmento, sem recarregar.
    window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, []);

  return token;
}
