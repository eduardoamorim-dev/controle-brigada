"use client";

import { useRef, useState } from "react";
import { Botao } from "./botao";
import { BotoesDoDialogo, Dialogo } from "./dialogo";
import { useSegurarSaida } from "./segurar-saida";
import { TEXTOS_DE_SAIDA } from "./textos-de-saida";

/**
 * Sair de um formulário de criação com algo preenchido pergunta antes, por
 * qualquer link. Ponha `pergunta` em algum lugar da tela.
 */
export function usePerguntaAoSair(
  preenchido: boolean,
  tipo: keyof typeof TEXTOS_DE_SAIDA = "novo",
) {
  const [saindo, setSaindo] = useState(false);
  const ir = useRef(() => {});
  useSegurarSaida(preenchido, (destino) => {
    ir.current = destino;
    setSaindo(true);
  });
  const pergunta = (
    <Dialogo
      alerta
      // É a pergunta de sair: quem responde pelo voltar é a guarda da tela.
      perguntaDeSaida
      aberto={saindo}
      aoFechar={() => setSaindo(false)}
      titulo={TEXTOS_DE_SAIDA[tipo].titulo}
      texto={TEXTOS_DE_SAIDA[tipo].texto}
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
          {TEXTOS_DE_SAIDA[tipo].sair}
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
