import { Mail } from "lucide-react";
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
        texto="Crie a empresa que você vai administrar. Você será o Master: decide o que cada pessoa pode fazer."
      />
      <div className="mb-6 flex items-start gap-3 rounded-cartao border border-linha bg-fundo-recuo p-4 text-corpo">
        <Mail className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 text-pretty">
          <span className="block font-semibold">Recebeu um convite?</span>
          Não crie uma empresa. Abra o link que chegou no seu e-mail para entrar
          na equipe.
        </p>
      </div>
      <FormularioDaEmpresa />
    </EntradaSuave>
  );
}
