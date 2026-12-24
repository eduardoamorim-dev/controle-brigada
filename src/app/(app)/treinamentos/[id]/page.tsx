import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import {
  fichaDoTreinamento,
  opcoesDoTreinamento,
} from "@/modulos/treinamentos/consulta";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { Ficha } from "./ficha";

export const metadata: Metadata = { title: "Treinamento" };

type Parametros = PageProps<"/treinamentos/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  // Quem não o enxerga recebe o mesmo "não encontrado" de um id qualquer.
  const ficha = await fichaDoTreinamento(ator, id);
  if (!ficha) notFound();
  const opcoes = ficha.pode.mudarParticipantes
    ? await opcoesDoTreinamento(ator)
    : null;

  return (
    <LimparAoSair key={id}>
      <Ficha
        ficha={ficha}
        pessoas={opcoes?.pessoas ?? []}
        hoje={hojeEmBrasilia()}
        semVerBrigada={!pode(ator, "brigada.ver")}
      />
    </LimparAoSair>
  );
}

export default function Pagina({ params }: PageProps<"/treinamentos/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
