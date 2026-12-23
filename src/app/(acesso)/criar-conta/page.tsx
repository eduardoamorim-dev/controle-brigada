import type { Metadata } from "next";
import { Suspense } from "react";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { SeLogadoVaiParaOPainel } from "../se-logado";
import { FormularioDeCadastro } from "./formulario";

export const metadata: Metadata = { title: "Criar conta" };

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense>
        <SeLogadoVaiParaOPainel />
      </Suspense>
      <Cabecalho
        titulo="Criar conta"
        texto="Gratuito para a sua empresa. Primeiro a sua conta, depois os dados da empresa."
      />
      <FormularioDeCadastro />
    </EntradaSuave>
  );
}
