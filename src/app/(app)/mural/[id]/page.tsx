import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ehId } from "@/modulos/comum/id";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoNovoDoAviso } from "@/modulos/mural/endereco";
import Carregando from "../../loading";

export const metadata: Metadata = { title: "Aviso" };

type Parametros = PageProps<"/mural/[id]">["params"];

/**
 * O aviso abre em janela, por cima do mural. Este endereço continua valendo
 * (está no Início e na ficha em Pessoas) e leva para o mural com a janela
 * aberta. O desvio não lê o aviso: quem lê é a janela, e quem não o alcança
 * recebe dela o mesmo "não encontrado" de um id qualquer.
 */
async function Conteudo({
  parametros,
}: {
  parametros: Parametros;
}): Promise<never> {
  await exigirContexto();
  const { id } = await parametros;
  if (!ehId(id)) notFound();
  return redirect(enderecoNovoDoAviso(id));
}

export default function Pagina({ params }: PageProps<"/mural/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
