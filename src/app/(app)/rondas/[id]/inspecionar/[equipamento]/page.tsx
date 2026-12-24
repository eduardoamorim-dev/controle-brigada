import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia, type Tipo } from "@/modulos/equipamentos/regras";
import { ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { rondaAbertaDe, telaDeInspecao } from "@/modulos/rondas/consulta";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { DA_TELA } from "../../../../equipamentos/tipos";
import Carregando from "../../../../loading";
import { SemAcesso } from "../../../../sem-acesso";
import { Inspecionar } from "./inspecionar";

export const metadata: Metadata = { title: "Inspecionar" };

type Parametros = PageProps<"/rondas/[id]/inspecionar/[equipamento]">["params"];

type Busca =
  PageProps<"/rondas/[id]/inspecionar/[equipamento]">["searchParams"];

async function Conteudo({
  parametros,
  busca,
}: {
  parametros: Parametros;
  busca: Busca;
}) {
  const { ator } = await exigirContexto();
  const { id, equipamento } = await parametros;
  if (!pode(ator, "rondas.inspecionar")) return <SemAcesso />;
  const tela = await telaDeInspecao(ator, id, equipamento);
  if (!tela) notFound();
  const hoje = hojeEmBrasilia();
  const tipo = tela.equipamento.tipo as Tipo;
  const { qr } = await busca;

  return (
    <LimparAoSair key={`${id}:${equipamento}`}>
      <Inspecionar
        tela={tela}
        rondaId={id}
        usuarioId={ator.usuarioId}
        hoje={hoje}
        rondaDoMes={
          tela.rondaAberta
            ? null
            : await rondaAbertaDe(ator, tela.equipamento.id)
        }
        umTipo={DA_TELA[tipo].um}
        qr={ehCodigoDoQr(qr) ? qr : undefined}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
  searchParams,
}: PageProps<"/rondas/[id]/inspecionar/[equipamento]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} busca={searchParams} />
    </Suspense>
  );
}
