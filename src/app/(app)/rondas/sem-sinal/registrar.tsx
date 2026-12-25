"use client";

// Registra o service worker da ronda sem sinal, com alcance só em /rondas/.
// Em desenvolvimento não registra nada. Na publicação, a variável do build
// diz se o service worker está ligado:
// - ligado: registra (o navegador busca /sw.js e instala a versão que guarda);
// - desligado: NÃO registra; se este aparelho já tem um registro de antes,
//   pede ao navegador para buscar /sw.js de novo, que agora é a versão que
//   apaga tudo e se desregistra.
//
// Este arquivo não fala com o servidor: quem busca /sw.js é o navegador.

import { useEffect, useState } from "react";

/** O mesmo alcance que o servidor permite; mais largo, o navegador recusa. */
const ALCANCE = "/rondas/";
const ARQUIVO = "/sw.js";

/**
 * Este aparelho já guardou a página que abre sem internet? Só é verdade com
 * o service worker ligado na publicação E ativo neste aparelho. Na dúvida
 * (navegador sem suporte, erro, ainda instalando), não.
 */
export function useAbreSemRede(): boolean {
  const [abre, setAbre] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (process.env.NEXT_PUBLIC_BRIGADA_SW !== "ligado") return;
    if (!("serviceWorker" in navigator)) return;
    let vivo = true;
    const ver = () =>
      navigator.serviceWorker
        .getRegistration(ALCANCE)
        .then((registro) => {
          if (vivo) setAbre(Boolean(registro?.active));
        })
        .catch(() => {
          if (vivo) setAbre(false);
        });
    void ver();
    // A instalação termina um pouco depois de a página abrir.
    const relogio = setInterval(ver, 5_000);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, []);
  return abre;
}

export function RegistrarSemSinal() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const ligado = process.env.NEXT_PUBLIC_BRIGADA_SW === "ligado";
    // Falha aqui nunca pode derrubar a página: sem service worker o sistema
    // funciona como sempre, só não abre sem rede.
    const ignorar = () => {};
    if (ligado) {
      navigator.serviceWorker
        .register(ARQUIVO, { scope: ALCANCE, updateViaCache: "none" })
        .catch(ignorar);
      return;
    }
    navigator.serviceWorker
      .getRegistration(ALCANCE)
      .then((registro) => registro?.update())
      .catch(ignorar);
  }, []);
  return null;
}
