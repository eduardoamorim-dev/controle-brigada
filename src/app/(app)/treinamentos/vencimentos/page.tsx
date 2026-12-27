import { Suspense } from "react";
import { enderecoNovoDosVencimentos } from "@/modulos/treinamentos/endereco";
import Carregando from "../../loading";
import { irParaTreinamentos } from "../destino";

type Busca = PageProps<"/treinamentos/vencimentos">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  return irParaTreinamentos(enderecoNovoDosVencimentos, busca);
}

export default function Pagina({
  searchParams,
}: PageProps<"/treinamentos/vencimentos">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
