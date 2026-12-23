import type { Metadata } from "next";
import { Suspense } from "react";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { SeLogadoVaiParaOPainel } from "../se-logado";
import { FormularioDoPedido } from "./formulario";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense>
        <SeLogadoVaiParaOPainel />
      </Suspense>
      <Cabecalho
        titulo="Esqueci minha senha"
        texto="Informe o e-mail da sua conta. Vamos enviar um link para criar uma senha nova."
      />
      <FormularioDoPedido />
    </EntradaSuave>
  );
}
