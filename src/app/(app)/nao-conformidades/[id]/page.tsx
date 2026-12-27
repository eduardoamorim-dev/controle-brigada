import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ehId } from "@/modulos/comum/id";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { enderecoNovoDoDetalheDeNc } from "@/modulos/rondas/endereco-de-nc";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";

export const metadata: Metadata = { title: "Não-conformidade" };

type Parametros = PageProps<"/nao-conformidades/[id]">["params"];

/**
 * A não-conformidade abre em janela, por cima da lista. Este endereço
 * continua valendo (está no Início, em Alertas, na auditoria, na ficha do
 * equipamento e na inspeção) e leva para a lista com a janela aberta. Quem lê
 * a não-conformidade é a página da lista, que corta pelo alcance da pessoa.
 */
async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  if (!pode(ator, "nao_conformidades.ver")) return <SemAcesso />;
  const { id } = await parametros;
  if (!ehId(id)) notFound();
  redirect(enderecoNovoDoDetalheDeNc(id));
}

export default function Pagina({
  params,
}: PageProps<"/nao-conformidades/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
