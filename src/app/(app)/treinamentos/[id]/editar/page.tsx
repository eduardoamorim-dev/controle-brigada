import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  fichaDoTreinamento,
  opcoesDoTreinamento,
} from "@/modulos/treinamentos/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { FormularioDeTreinamento } from "../../formulario";

export const metadata: Metadata = { title: "Editar treinamento" };

type Parametros = PageProps<"/treinamentos/[id]/editar">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  const ficha = await fichaDoTreinamento(ator, id);
  if (!ficha) notFound();
  const opcoes = await opcoesDoTreinamento(ator);
  if (!opcoes || !ficha.pode.editar) return <SemAcesso />;
  return (
    <LimparAoSair key={`${id}-${ficha.versao}`}>
      <CabecalhoDaPagina
        titulo="Editar treinamento"
        caminho={[{ href: `/treinamentos/${id}`, rotulo: ficha.tipo }]}
      />
      <FormularioDeTreinamento
        opcoes={opcoes}
        hoje={hojeEmBrasilia()}
        editado={ficha}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
}: PageProps<"/treinamentos/[id]/editar">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
