"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Botao } from "./botao";
import { BotoesDoDialogo, Dialogo } from "./dialogo";

/**
 * Sair de um formulário de criação com algo preenchido pergunta antes. Ponha
 * `segurar` no voltar e no Cancelar, e `pergunta` em algum lugar da tela.
 */
export function usePerguntaAoSair(preenchido: boolean, destino: string) {
  const router = useRouter();
  const [saindo, setSaindo] = useState(false);
  const segurar = (e: { preventDefault: () => void }) => {
    if (!preenchido) return;
    e.preventDefault();
    setSaindo(true);
  };
  const pergunta = (
    <Dialogo
      alerta
      aberto={saindo}
      aoFechar={() => setSaindo(false)}
      titulo="Sair sem adicionar?"
      texto="O que você preencheu será perdido."
    >
      <BotoesDoDialogo>
        <Botao tamanho="grande" onClick={() => router.push(destino)}>
          Sair sem adicionar
        </Botao>
        <Botao
          variante="secundario"
          tamanho="grande"
          onClick={() => setSaindo(false)}
        >
          Continuar aqui
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
  return { segurar, pergunta };
}
