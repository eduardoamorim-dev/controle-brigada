import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { programacoes } from "@/modulos/rondas/consulta";
import { enderecoDeRondas } from "@/modulos/rondas/endereco";
import { hojeDasRondas } from "@/modulos/rondas/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { FormularioDeRonda } from "../../planejar/formulario";
import { lugaresParaPlanejar } from "../../planejar/lugares";

export const metadata: Metadata = { title: "Mudar programação" };

type Parametros = PageProps<"/rondas/programacao/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  const achada = (await programacoes(ator)).find((p) => p.id === id);
  if (!achada?.possoMudar) notFound();
  const unidades = await lugaresParaPlanejar(ator);

  return (
    <>
      <CabecalhoDaPagina
        titulo="Mudar programação"
        caminho={[
          { href: "/rondas", rotulo: "Rondas" },
          {
            href: enderecoDeRondas({ aba: "programacao" }),
            rotulo: "Programação",
          },
        ]}
      />
      <p className="mt-6 text-leitura text-apoio wrap-anywhere">
        {DO_TIPO[achada.tipo as Tipo].nome} · {achada.unidade}
      </p>
      <LimparAoSair key={`${id}:${achada.versao}`}>
        <FormularioDeRonda
          unidades={unidades}
          programados={[]}
          hoje={hojeDasRondas()}
          mudando={{
            id: achada.id,
            versao: achada.versao,
            unidadeId: achada.unidadeId,
            tipo: achada.tipo,
            edificacaoIds: achada.edificacaoIds,
            repeticao: achada.repeticao,
            dia: achada.dia,
            definirPorPavimento: achada.definirPorPavimento,
          }}
        />
      </LimparAoSair>
    </>
  );
}

export default function Pagina({
  params,
}: PageProps<"/rondas/programacao/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
