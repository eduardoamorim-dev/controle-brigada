import type { Metadata } from "next";
import { Suspense } from "react";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { SeLogadoVaiParaOPainel } from "../se-logado";
import { AvisoDaEntrada } from "./aviso-da-entrada";
import { FormularioDeEntrada } from "./formulario";
import { GuardadasNoAparelho } from "./guardadas-no-aparelho";

export const metadata: Metadata = { title: "Entrar" };

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense>
        <SeLogadoVaiParaOPainel />
      </Suspense>
      <Cabecalho titulo="Entrar" texto="Use seu e-mail ou seu CPF e a senha." />
      <Suspense>
        <AvisoDaEntrada />
      </Suspense>
      <GuardadasNoAparelho />
      <FormularioDeEntrada />
    </EntradaSuave>
  );
}
