import { Suspense } from "react";
import { enderecoNovoDoCargoNovo } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { irParaConfiguracoes } from "../../../configuracoes/desvio";
import Carregando from "../../../loading";

// `/empresa/cargos/novo` virou `/configuracoes/cargos/novo`. O `?de=` (o
// cargo que se duplica) vai junto, conferido pelo tradutor do módulo.
type Busca = PageProps<"/empresa/cargos/novo">["searchParams"];

async function Desvio({ busca }: { busca: Busca }) {
  return irParaConfiguracoes(async () => enderecoNovoDoCargoNovo(await busca));
}

export default function Pagina({
  searchParams,
}: PageProps<"/empresa/cargos/novo">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio busca={searchParams} />
    </Suspense>
  );
}
