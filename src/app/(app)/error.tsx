"use client";

import { CabecalhoDeEstado } from "@/ui/cabecalho-da-pagina";
import { ErroInesperado, type PropsDeErro } from "@/ui/erro-inesperado";

// Falha em uma página da área logada: o menu continua no lugar.
export default function Erro(props: PropsDeErro) {
  return (
    <>
      <CabecalhoDeEstado />
      <ErroInesperado {...props} />
    </>
  );
}
