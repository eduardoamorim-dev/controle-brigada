"use client";

import { useEffect, useState } from "react";
import {
  aoMudar,
  contarDeOutrasContas,
  lerFila,
  type NaFila,
  temGuarda,
} from "./guarda";

/** Há conexão, pelo que o navegador diz. É pista, não garantia. */
export function useConectado() {
  const [conectado, setConectado] = useState(true);
  useEffect(() => {
    const ver = () => setConectado(navigator.onLine);
    ver();
    window.addEventListener("online", ver);
    window.addEventListener("offline", ver);
    return () => {
      window.removeEventListener("online", ver);
      window.removeEventListener("offline", ver);
    };
  }, []);
  return conectado;
}

/**
 * A fila desta conta neste aparelho, relida a cada mudança (desta aba ou de
 * outra). `falhou`: o aparelho não deixou ler; a tela não afirma que está
 * vazia.
 */
export function useFila(chaveLocal: string) {
  const [fila, setFila] = useState<NaFila[]>([]);
  const [deOutras, setDeOutras] = useState(0);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (!temGuarda()) return;
    let vivo = true;
    const ler = () =>
      Promise.all([lerFila(chaveLocal), contarDeOutrasContas(chaveLocal)])
        .then(([itens, outras]) => {
          if (!vivo) return;
          setFila(itens);
          setDeOutras(outras);
          setFalhou(false);
        })
        .catch(() => {
          if (vivo) setFalhou(true);
        });
    void ler();
    const parar = aoMudar(() => void ler());
    return () => {
      vivo = false;
      parar();
    };
  }, [chaveLocal]);
  return { fila, deOutras, falhou };
}
