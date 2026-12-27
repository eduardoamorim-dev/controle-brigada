import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ehId } from "@/modulos/comum/id";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoNovoDaEdicao } from "@/modulos/mural/endereco";
import Carregando from "../../../loading";

export const metadata: Metadata = { title: "Editar aviso" };

type Parametros = PageProps<"/mural/[id]/editar">["params"];

/**
 * Editar é um passo dentro da janela do aviso. Este endereço leva para o
 * mural com o aviso aberto nesse passo; quem não pode editar vê só o aviso, e
 * quem não o alcança, "não encontrado".
 */
async function Conteudo({
  parametros,
}: {
  parametros: Parametros;
}): Promise<never> {
  await exigirContexto();
  const { id } = await parametros;
  if (!ehId(id)) notFound();
  return redirect(enderecoNovoDaEdicao(id));
}

export default function Pagina({ params }: PageProps<"/mural/[id]/editar">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
