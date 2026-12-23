import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { obterSessao } from "@/modulos/identidade/sessao";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { FormularioDeTroca } from "./formulario";

export const metadata: Metadata = { title: "Criar sua senha" };

async function Guarda() {
  const sessao = await obterSessao();
  if (!sessao) redirect("/entrar");
  if (!sessao.user.trocarSenha) redirect("/painel");
  return null;
}

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense>
        <Guarda />
      </Suspense>
      <Cabecalho
        titulo="Crie a sua senha"
        texto="A senha que você recebeu é provisória. Escolha uma que só você conheça."
      />
      <FormularioDeTroca />
    </EntradaSuave>
  );
}
