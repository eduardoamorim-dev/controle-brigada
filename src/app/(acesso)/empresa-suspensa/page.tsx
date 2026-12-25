import type { Metadata } from "next";
import { Suspense } from "react";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { Conteudo } from "./conteudo";

export const metadata: Metadata = { title: "Acesso suspenso" };

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense
        fallback={
          <div aria-busy="true">
            <Cabecalho titulo="Acesso suspenso" texto="Um instante." />
          </div>
        }
      >
        <Conteudo />
      </Suspense>
    </EntradaSuave>
  );
}
