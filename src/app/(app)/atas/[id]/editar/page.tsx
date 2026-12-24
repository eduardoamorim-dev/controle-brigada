import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { fichaDaAta, opcoesDaAta } from "@/modulos/atas/consulta";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { FormularioDeAta } from "../../formulario";

export const metadata: Metadata = { title: "Editar ata" };

type Parametros = PageProps<"/atas/[id]/editar">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  // Quem não a enxerga recebe o mesmo "não encontrado" de um id qualquer.
  const ficha = await fichaDaAta(ator, id);
  if (!ficha) notFound();
  const opcoes = await opcoesDaAta(ator);
  // Só rascunho se edita: publicada corrige-se com retificação, na ficha.
  if (!opcoes || !ficha.pode.editar) return <SemAcesso />;
  return (
    <LimparAoSair key={`${id}-${ficha.versao}`}>
      <CabecalhoDaPagina
        titulo="Editar ata"
        caminho={[{ href: `/atas/${id}`, rotulo: ficha.titulo }]}
      />
      <FormularioDeAta
        opcoes={opcoes}
        hoje={hojeEmBrasilia()}
        editada={ficha}
      />
    </LimparAoSair>
  );
}

export default function Pagina({ params }: PageProps<"/atas/[id]/editar">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
