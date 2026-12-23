import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirUsuario } from "@/modulos/identidade/sessao";
import { carregarContextoDaEmpresa } from "@/modulos/organizacoes/servico";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { FormularioDaEmpresa } from "./formulario";

export const metadata: Metadata = { title: "Sua empresa" };

async function Guarda() {
  const usuario = await exigirUsuario();
  if (await carregarContextoDaEmpresa(usuario.id)) redirect("/painel");
  return null;
}

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense>
        <Guarda />
      </Suspense>
      <Cabecalho
        titulo="Sua empresa"
        texto="Você será o master: quem controla tudo e decide o que cada pessoa pode fazer."
      />
      <FormularioDaEmpresa />
    </EntradaSuave>
  );
}
