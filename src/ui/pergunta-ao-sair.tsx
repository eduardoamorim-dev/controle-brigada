"use client";

import { useRef, useState } from "react";
import { Botao } from "./botao";
import { BotoesDoDialogo, Dialogo } from "./dialogo";
import { useSegurarSaida } from "./segurar-saida";

/**
 * Sair de um formulário de criação com algo preenchido pergunta antes, por
 * qualquer link. Ponha `pergunta` em algum lugar da tela.
 */
export function usePerguntaAoSair(preenchido: boolean) {
  const [saindo, setSaindo] = useState(false);
  const ir = useRef(() => {});
  useSegurarSaida(preenchido, (destino) => {
    ir.current = destino;
    setSaindo(true);
  });
  const pergunta = (
    <Dialogo
      alerta
      aberto={saindo}
      aoFechar={() => setSaindo(false)}
      titulo="Sair sem adicionar?"
      texto="O que você preencheu será perdido."
    >
      <BotoesDoDialogo>
        <Botao
          tamanho="grande"
          onClick={() => {
            // Fecha antes de ir: um Sair que falha abre o aviso dele.
            setSaindo(false);
            ir.current();
          }}
        >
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
  return { pergunta };
}
