import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { fichaDaNaoConformidade } from "@/modulos/rondas/consulta";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { Ficha } from "./ficha";

export const metadata: Metadata = { title: "Não-conformidade" };

type Parametros = PageProps<"/nao-conformidades/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  if (!pode(ator, "nao_conformidades.ver")) return <SemAcesso />;
  const ficha = await fichaDaNaoConformidade(ator, id);
  if (!ficha) notFound();

  return (
    <LimparAoSair key={id}>
      <Ficha ficha={ficha} hoje={hojeEmBrasilia()} />
    </LimparAoSair>
  );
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
