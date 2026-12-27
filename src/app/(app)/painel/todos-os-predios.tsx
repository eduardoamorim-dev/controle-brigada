"use client";

import { type ReactNode, useState } from "react";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";

/**
 * O bloco "Por prédio" mostra só os que mais pedem cuidado. Este botão abre
 * a lista inteira numa janela, na mesma ordem e com as mesmas colunas. A
 * tabela vem pronta do servidor (`children`): aqui só se abre e fecha.
 */
export function TodosOsPredios({
  quantos,
  children,
}: {
  quantos: number;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Botao
        variante="secundario"
        tamanho="pequeno"
        aria-haspopup="dialog"
        onClick={() => setAberto(true)}
      >
        Ver os {quantos} prédios
      </Botao>
      <Dialogo
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo="Por prédio"
        apoio={`${quantos} prédios, dos que mais pedem cuidado para os que estão em dia.`}
        largura="detalhe"
      >
        {children}
      </Dialogo>
    </>
  );
}
