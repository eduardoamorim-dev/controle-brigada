import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  edificacoesParaEquipamentos,
  proximoCodigo,
} from "@/modulos/equipamentos/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { FormularioDeEquipamento } from "../../formulario";
import { tipoDoEndereco } from "../../tipos";

export const metadata: Metadata = { title: "Adicionar equipamento" };

type Parametros = PageProps<"/equipamentos/[tipo]/novo">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { tipo } = await parametros;
  if (!pode(ator, "equipamentos.editar")) return <SemAcesso />;
  const qual = tipoDoEndereco(tipo);
  if (!qual) notFound();
  const [edificacoes, codigo] = await Promise.all([
    edificacoesParaEquipamentos(ator),
    proximoCodigo(ator, qual),
  ]);
  // Sem onde pôr, a lista explica o que falta.
  if (edificacoes.length === 0) redirect(enderecoDaLista({ tipo: qual }));

  return (
    <LimparAoSair key={qual}>
      <FormularioDeEquipamento
        tipo={qual}
        codigoSugerido={codigo ?? ""}
        hoje={hojeEmBrasilia()}
        edificacoes={edificacoes}
        podeEtiquetar={pode(ator, "equipamentos.etiquetas")}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
}: PageProps<"/equipamentos/[tipo]/novo">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
