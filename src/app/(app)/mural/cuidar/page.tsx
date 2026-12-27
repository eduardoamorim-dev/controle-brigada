import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoNovoDosCuidados } from "@/modulos/mural/endereco";
import Carregando from "../../loading";

export const metadata: Metadata = { title: "Avisos que cuido" };

type Busca = PageProps<"/mural/cuidar">["searchParams"];

/**
 * "Avisos que cuido" é uma aba do mural. Este endereço leva para ela, na
 * mesma página. Quem não publica cai no mural: é a página de lá que confere.
 */
async function Conteudo({ busca }: { busca: Busca }): Promise<never> {
  await exigirContexto();
  return redirect(enderecoNovoDosCuidados(await busca));
}

export default function Pagina({ searchParams }: PageProps<"/mural/cuidar">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
