import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { telaDeDistribuicao } from "@/modulos/rondas/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { mesPorExtenso } from "../../textos";
import { Distribuir } from "./distribuir";

export const metadata: Metadata = { title: "Distribuir a ronda" };

type Parametros = PageProps<"/rondas/[id]/distribuir">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  if (!pode(ator, "rondas.distribuir")) return <SemAcesso />;
  const tela = await telaDeDistribuicao(ator, id);
  if (!tela) notFound();
  const nome = DO_TIPO[tela.tipo as Tipo].nome;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Distribuir a ronda"
        caminho={[
          { href: "/rondas", rotulo: "Rondas" },
          { href: `/rondas/${id}`, rotulo: nome },
        ]}
      />
      <p className="mt-6 text-corpo text-texto-suave wrap-anywhere">
        {mesPorExtenso(tela.mes)}
      </p>
      <LimparAoSair key={id}>
        <Distribuir tela={tela} />
      </LimparAoSair>
    </>
  );
}

export default function Pagina({
  params,
}: PageProps<"/rondas/[id]/distribuir">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
