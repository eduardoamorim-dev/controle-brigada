import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { fichaDoEquipamento } from "@/modulos/equipamentos/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../../loading";
import { SemAcesso } from "../../../../sem-acesso";
import { FormularioDeEquipamento } from "../../../formulario";
import { tipoDoEndereco } from "../../../tipos";

export const metadata: Metadata = { title: "Editar equipamento" };

type Parametros = PageProps<"/equipamentos/[tipo]/[id]/editar">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { tipo, id } = await parametros;
  if (!pode(ator, "equipamentos.editar")) return <SemAcesso />;
  const qual = tipoDoEndereco(tipo);
  if (!qual) notFound();
  const ficha = await fichaDoEquipamento(ator, id);
  if (!ficha || ficha.tipo !== qual) notFound();
  if (!ficha.podeEditar) return <SemAcesso />;
  // Retirado só abre para leitura.
  if (ficha.situacao === "retirado") redirect(enderecoDaLista({ item: id }));

  return (
    <LimparAoSair key={id}>
      <FormularioDeEquipamento
        // A página volta escondida como estava: versão nova, formulário novo.
        key={ficha.versao}
        tipo={qual}
        ficha={ficha}
        hoje={hojeEmBrasilia()}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
}: PageProps<"/equipamentos/[tipo]/[id]/editar">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
