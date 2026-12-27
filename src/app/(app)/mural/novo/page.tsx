import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoDoMural } from "@/modulos/mural/endereco";
import Carregando from "../../loading";

export const metadata: Metadata = { title: "Novo aviso" };

/**
 * "Novo aviso" é uma janela do mural. Este endereço leva para o mural com ela
 * aberta. Quem não publica cai no mural: é a página de lá que confere.
 */
async function Conteudo(): Promise<never> {
  await exigirContexto();
  return redirect(enderecoDoMural({ novo: true }));
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
