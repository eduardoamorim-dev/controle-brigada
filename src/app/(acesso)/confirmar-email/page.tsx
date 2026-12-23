import type { Metadata } from "next";
import { Suspense } from "react";
import { obterSessao } from "@/modulos/identidade/sessao";
import { EntradaSuave } from "@/ui/entrada-suave";
import { SemJavaScript } from "../sem-javascript";
import { Confirmacao } from "./formulario";

export const metadata: Metadata = { title: "Confirmar e-mail" };

/**
 * Quem está logado não é mandado embora: o link pode ser de outra conta. Só
 * sem link nenhum não há o que fazer aqui.
 */
async function ConfirmacaoComSessao() {
  return <Confirmacao logado={Boolean(await obterSessao())} />;
}

export default function Pagina() {
  return (
    <EntradaSuave>
      <SemJavaScript titulo="Confirmar e-mail" />
      <div className="so-com-js">
        <Suspense>
          <ConfirmacaoComSessao />
        </Suspense>
      </div>
    </EntradaSuave>
  );
}
