"use client";

// O aviso de "esta página é da conta anterior": em outra aba a pessoa saiu e
// OUTRA conta entrou neste aparelho, e esta página (desenhada para a conta
// de antes) ficou para trás. Daqui nada mais serve: o servidor responde pela
// conta de agora. O caminho é um só, recarregar.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Botao } from "@/ui/botao";

// O AVISO DO ALTO JÁ ESTÁ NA TELA? Quem descobre que a conta mudou é a faixa
// do alto (ela pergunta ao servidor); quem oferece "Guardar para usar sem
// sinal" são os cartões dos pavimentos, em outro canto da página. Com o
// aviso no alto, o convite não pode continuar ali: tocar nele só traria um
// segundo aviso igual. Este recado, na memória da página, liga os dois.
let noAlto = false;
const cartoes = new Set<() => void>();

/** A faixa do alto diz se está mostrando o aviso de conta mudada. */
export function avisoDoAltoNaTela(sim: boolean) {
  if (noAlto === sim) return;
  noAlto = sim;
  for (const redesenhar of [...cartoes]) redesenhar();
}

/** Para os cartões: o aviso de conta mudada já está no alto da página? */
export function useAvisoDoAlto() {
  return useSyncExternalStore(
    (redesenhar) => {
      cartoes.add(redesenhar);
      return () => cartoes.delete(redesenhar);
    },
    () => noAlto,
    () => false,
  );
}

export function ContaMudou({
  conectado,
  nadaGuardado = false,
  focar = false,
}: {
  conectado: boolean;
  /** A pessoa acabou de pedir para guardar: dizer que não guardou. */
  nadaGuardado?: boolean;
  /**
   * O aviso tomou o lugar do botão em que a pessoa tocou: o foco, que cairia
   * no corpo da página, vai para o botão de recarregar (ou, com ele parado
   * por falta de rede, para a frase).
   */
  focar?: boolean;
}) {
  const frase = useRef<HTMLParagraphElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  // Só ao aparecer: a rede caindo depois não tira o foco de onde estiver.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda uma vez, de propósito.
  useEffect(() => {
    if (!focar) return;
    (conectado ? botao.current : frase.current)?.focus();
  }, []);
  return (
    <>
      <p
        ref={frase}
        // Alcançável pelo foco posto por aqui, e não pelo Tab.
        tabIndex={-1}
        role="alert"
        className="text-atencao"
      >
        A conta aberta neste aparelho mudou, e esta página é da conta anterior.
        {nadaGuardado && " Nada foi guardado."} Recarregue a página para
        continuar.
      </p>
      {!conectado && (
        <p className="text-atencao">
          Sem conexão: recarregue quando tiver sinal.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Botao
          ref={botao}
          variante="secundario"
          // Sem rede, recarregar trocaria esta página pela tela de erro do
          // navegador.
          disabled={!conectado}
          onClick={() => window.location.reload()}
        >
          Recarregar a página
        </Botao>
      </div>
    </>
  );
}
