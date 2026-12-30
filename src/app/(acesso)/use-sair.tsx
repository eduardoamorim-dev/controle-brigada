"use client";

import { useRef, useState } from "react";
import { sairSemRedirecionar } from "@/modulos/identidade/acoes";
import { apagarTodosOsRascunhos } from "../(app)/rondas/rascunho";
import { NaoDeixouApagar } from "../(app)/rondas/sem-sinal/nao-deixou-apagar";
import { avisarQueAContaSaiu } from "../(app)/rondas/sem-sinal/saida-da-conta";
import { limparAparelho } from "./comecar/limpar-aparelho";
import { encerrarSessao } from "./encerrar-sessao";
import { semCair } from "./sem-rede";

/**
 * O Sair das telas de acesso. `depois` roda com a sessão já encerrada: cada
 * tela diz para onde vai. Devolve também a pergunta de quando o aparelho não
 * deixa apagar o que está guardado, que a tela desenha em qualquer lugar.
 */
export function useSair(depois: () => void | Promise<void>) {
  const [saindo, setSaindo] = useState(false);
  const [falha, setFalha] = useState<string>();
  const [ficou, setFicou] = useState(false);
  // Dois toques seguidos não encerram duas vezes.
  const ocupado = useRef(false);

  const sair = async (mesmoSemApagar = false) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setSaindo(true);
    setFalha(undefined);
    try {
      const fim = await encerrarSessao(
        {
          limparAparelho,
          encerrar: () =>
            semCair<{ erro?: string }>(async () => {
              await sairSemRedirecionar();
              return {};
            }),
          avisarQueAContaSaiu,
          apagarTodosOsRascunhos,
        },
        { mesmoSemApagar },
      );
      if ("ficou" in fim) setFicou(true);
      else if ("erro" in fim) setFalha(fim.erro);
      else await depois();
    } finally {
      ocupado.current = false;
      setSaindo(false);
    }
  };

  const pergunta = (
    <NaoDeixouApagar
      aberto={ficou}
      aoFechar={() => setFicou(false)}
      aoSair={() => {
        setFicou(false);
        void sair(true);
      }}
      saindo={saindo}
      ficar="Continuar aqui"
    />
  );

  return { sair: () => void sair(), saindo, falha, pergunta };
}
