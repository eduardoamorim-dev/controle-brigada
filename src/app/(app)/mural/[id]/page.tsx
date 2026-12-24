import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { fichaDoAviso } from "@/modulos/mural/consulta";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { Aviso } from "./aviso";

export const metadata: Metadata = { title: "Aviso" };

type Parametros = PageProps<"/mural/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  // Quem não o alcança recebe o mesmo "não encontrado" de um id qualquer.
  const ficha = await fichaDoAviso(ator, id);
  if (!ficha) notFound();
  return (
    <LimparAoSair key={id}>
      <Aviso ficha={ficha} />
    </LimparAoSair>
  );
}

export default function Pagina({ params }: PageProps<"/mural/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
