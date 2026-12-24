import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DO_TIPO } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  checklistDaEmpresa,
  versaoDoChecklist,
} from "@/modulos/rondas/consulta";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { tipoDoApelido } from "../nomes";
import { Checklist } from "./checklist";

export const metadata: Metadata = { title: "Checklist" };

type Parametros = PageProps<"/rondas/checklists/[tipo]">["params"];
type Busca = PageProps<"/rondas/checklists/[tipo]">["searchParams"];

async function Conteudo({
  parametros,
  busca,
}: {
  parametros: Parametros;
  busca: Busca;
}) {
  const { ator } = await exigirContexto();
  const tipo = tipoDoApelido((await parametros).tipo);
  if (!tipo) notFound();
  const lista = await checklistDaEmpresa(ator, tipo);
  if (!lista) return <SemAcesso />;
  const pedida = Number((await busca).versao);
  const antiga =
    pedida && pedida !== lista.versao
      ? await versaoDoChecklist(ator, tipo, pedida)
      : null;

  return (
    <LimparAoSair key={`${tipo}:${antiga?.versao ?? ""}`}>
      <Checklist
        tipo={tipo}
        nome={DO_TIPO[tipo].nome}
        lista={lista}
        antiga={antiga}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
  searchParams,
}: PageProps<"/rondas/checklists/[tipo]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} busca={searchParams} />
    </Suspense>
  );
}
