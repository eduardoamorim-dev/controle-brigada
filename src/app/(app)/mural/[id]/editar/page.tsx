import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { fichaDoAviso, opcoesDoAviso } from "@/modulos/mural/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { FormularioDeAviso } from "../../formulario";

export const metadata: Metadata = { title: "Editar aviso" };

type Parametros = PageProps<"/mural/[id]/editar">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  const [ficha, opcoes] = await Promise.all([
    fichaDoAviso(ator, id),
    opcoesDoAviso(ator),
  ]);
  if (!ficha?.pode.editar || !opcoes) notFound();
  return (
    <LimparAoSair key={id}>
      <CabecalhoDaPagina
        titulo="Editar aviso"
        caminho={[{ href: `/mural/${ficha.id}`, rotulo: ficha.titulo }]}
      />
      <FormularioDeAviso
        opcoes={opcoes}
        hoje={hojeEmBrasilia()}
        // Só o que o formulário usa: a ficha leva nomes de quem leu.
        editado={{
          id: ficha.id,
          versao: ficha.versao,
          titulo: ficha.titulo,
          texto: ficha.texto,
          prioridade: ficha.prioridade,
          valeDe: ficha.valeDe,
          valeAte: ficha.valeAte,
          unidadeId: ficha.unidadeId,
          edificacaoId: ficha.edificacaoId,
          lugar: ficha.lugar,
        }}
      />
    </LimparAoSair>
  );
}

export default function Pagina({ params }: PageProps<"/mural/[id]/editar">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
