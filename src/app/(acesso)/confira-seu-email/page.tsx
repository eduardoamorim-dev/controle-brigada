import type { Metadata } from "next";
import { Suspense } from "react";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { SeLogadoVaiParaOPainel } from "../se-logado";
import { FormularioDeReenvio } from "./formulario";

export const metadata: Metadata = { title: "Confira seu e-mail" };

// A tela não sabe qual foi o e-mail, de propósito: nada vem pela URL.
export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense>
        <SeLogadoVaiParaOPainel />
      </Suspense>
      <Cabecalho
        titulo="Confira seu e-mail"
        texto="Enviamos um link para o e-mail informado. Abra o link para continuar. Se não encontrar, veja a caixa de spam."
      />
      <FormularioDeReenvio />
    </EntradaSuave>
  );
}
