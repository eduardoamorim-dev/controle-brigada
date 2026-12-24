import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { arvoreDaEdificacao } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../../loading";
import { SemAcesso } from "../../../../sem-acesso";
import { FormularioDeAndares } from "./formulario";

export const metadata: Metadata = { title: "Criar vários andares" };

type Parametros = PageProps<"/empresa/estrutura/[id]/andares">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  const achada = await arvoreDaEdificacao(ator, id);
  if (!achada) notFound();
  const { unidade, edificacao } = achada;
  if (!edificacao.podeEditar) return <SemAcesso />;
  // Arquivada só abre para leitura.
  if (unidade.arquivado || edificacao.arquivado) {
    redirect(`/empresa/estrutura/${edificacao.id}`);
  }

  return (
    <LimparAoSair key={id}>
      <FormularioDeAndares
        edificacao={{ id: edificacao.id, nome: edificacao.nome }}
        // Nome não se repete entre irmãos: o que já está na raiz trava.
        existentes={edificacao.locais.map((l) => l.nome)}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
}: PageProps<"/empresa/estrutura/[id]/andares">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
