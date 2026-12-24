"use client";

import { TriangleAlert } from "lucide-react";
import { Botao } from "./botao";
import { TelaDeEstado } from "./tela-de-estado";

export type PropsDeErro = {
  error: unknown;
  retry: () => void;
};

/**
 * Tela de falha inesperada, usada pelos arquivos error.tsx. A mensagem do
 * erro nunca aparece: pode ter detalhe interno. O código (digest) serve
 * para achar o registro no servidor.
 */
export function ErroInesperado({ error, retry }: PropsDeErro) {
  const codigo =
    error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <div role="alert">
      <TelaDeEstado
        icone={TriangleAlert}
        erro
        titulo="Algo deu errado"
        texto="Não conseguimos abrir esta tela. Tente de novo em instantes."
      >
        <Botao tamanho="grande" onClick={() => retry()}>
          Tentar de novo
        </Botao>
        {codigo && (
          <p className="basis-full font-mono text-legenda text-texto-suave wrap-anywhere">
            Código do erro: {codigo}
          </p>
        )}
      </TelaDeEstado>
    </div>
  );
}
