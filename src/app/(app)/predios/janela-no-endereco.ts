"use client";

import { useEffect, useRef, useState } from "react";

// JANELA COM ENDEREÇO, SEM IR AO SERVIDOR. As janelas de Prédios (adicionar
// edificação, adicionar unidade, criar vários andares) usam dados que a página
// já tem. Abrir e fechar só mexe no endereço: quem recebe o link abre a página
// com a janela aberta, e o "voltar" do navegador fecha a janela.
//
// Três cuidados, aprendidos na tela de Pessoas:
// 1. Fechar desfaz a entrada que a tela empilhou, em vez de deixar para trás
//    um "voltar" que não muda nada. A entrada leva uma marca que o navegador
//    guarda com ela, para isso valer também depois de recarregar a página.
// 2. O "voltar" com rascunho não joga fora o que foi digitado: a tela avança
//    de novo para a janela e pergunta, como o Esc.
// 3. O "voltar" que o próprio fechar dispara não pode ser lido como o de
//    quem ainda tem rascunho.

const POR_CIMA = { janelaDePredios: true };
const estaPorCima = () =>
  (window.history.state as { janelaDePredios?: boolean } | null)
    ?.janelaDePredios === true;

/** Os parâmetros do endereço de agora, para o leitor do módulo. */
export const parametrosDaqui = (): Record<string, string> =>
  Object.fromEntries(new URL(window.location.href).searchParams);

export function useJanelaNoEndereco<T>({
  doEndereco,
  ler,
  endereco,
  rascunho,
  aoSegurar,
}: {
  /** O que o servidor leu do endereço ao desenhar a página. */
  doEndereco: T | null;
  /** Lê a janela do endereço de agora, pelo leitor do módulo. */
  ler: () => T | null;
  /** O endereço com a janela aberta (ou sem ela, com `null`). */
  endereco: (valor: T | null) => string;
  /** Há algo digitado que o "voltar" jogaria fora? */
  rascunho?: () => boolean;
  /** O "voltar" foi segurado por causa do rascunho: hora de perguntar. */
  aoSegurar?: () => void;
}) {
  const [valor, setValor] = useState<T | null>(doEndereco);
  const chave = JSON.stringify(doEndereco);
  // biome-ignore lint/correctness/useExhaustiveDependencies: acompanha o endereço lido no servidor, pelo conteúdo
  useEffect(() => setValor(doEndereco), [chave]);

  // O que o ouvinte do "voltar" precisa saber, sempre do último desenho.
  const vivo = useRef({ valor, ler, rascunho, aoSegurar });
  vivo.current = { valor, ler, rascunho, aoSegurar };
  const empurrou = useRef(false);
  const fechando = useRef(false);
  const foco = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const caminho = window.location.pathname;
    const aoAndar = () => {
      const agora = vivo.current;
      const novo = agora.ler();
      if (fechando.current) {
        fechando.current = false;
        setValor(novo);
        return;
      }
      if (
        agora.valor !== null &&
        novo === null &&
        agora.rascunho?.() &&
        // Só quando o "voltar" ficou nesta página: se saiu dela, não há
        // janela para onde voltar.
        window.location.pathname === caminho
      ) {
        window.history.forward();
        agora.aoSegurar?.();
        return;
      }
      if (novo === null) empurrou.current = false;
      setValor(novo);
    };
    window.addEventListener("popstate", aoAndar);
    return () => window.removeEventListener("popstate", aoAndar);
  }, []);

  const abrir = (novo: T, de: HTMLElement | null) => {
    foco.current = de;
    empurrou.current = true;
    setValor(novo);
    window.history.pushState({ ...POR_CIMA }, "", endereco(novo));
  };

  const fechar = () => {
    setValor(null);
    if (empurrou.current || estaPorCima()) {
      empurrou.current = false;
      fechando.current = true;
      window.history.back();
      return;
    }
    // Chegou pelo link: troca o endereço no lugar, sem empilhar nada.
    window.history.replaceState(null, "", endereco(null));
  };

  return { valor, abrir, fechar, foco: foco.current };
}
