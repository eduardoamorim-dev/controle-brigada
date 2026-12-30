"use client";

import { Botao } from "@/ui/botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";

/**
 * A pergunta de quando o aparelho não deixou apagar o que estava guardado
 * para usar sem sinal. A sessão ainda NÃO encerrou: a pessoa decide se sai
 * assim mesmo, sabendo que o pacote continua no aparelho. Uma peça só, para o
 * Sair do menu da conta e o das telas de acesso dizerem a mesma coisa.
 */
export function NaoDeixouApagar({
  aberto,
  aoFechar,
  aoSair,
  saindo,
  ficar,
  devolverFocoA,
}: {
  aberto: boolean;
  aoFechar: () => void;
  /** "Sair mesmo assim": quem chama fecha a pergunta e encerra a sessão. */
  aoSair: () => void;
  saindo: boolean;
  /** O rótulo de quem desiste: muda com a tela em que a pessoa fica. */
  ficar: string;
  devolverFocoA?: HTMLElement | null;
}) {
  return (
    <Dialogo
      alerta
      aberto={aberto}
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      titulo="Este aparelho não deixou apagar as inspeções guardadas"
      texto="Você ainda não saiu. O que foi guardado para usar sem sinal continua neste aparelho. Se sair mesmo assim, limpe os dados deste site nas configurações do navegador antes de deixar o aparelho com outra pessoa."
    >
      <BotoesDoDialogo>
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          {ficar}
        </Botao>
        <Botao
          variante="perigo"
          tamanho="grande"
          carregando={saindo}
          onClick={aoSair}
        >
          Sair mesmo assim
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}
