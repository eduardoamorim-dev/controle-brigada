import { Suspense } from "react";
import { enderecoNovoDoCargo } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { irParaConfiguracoes } from "../../../configuracoes/desvio";
import Carregando from "../../../loading";

// `/empresa/cargos/<id>` virou `/configuracoes/cargos/<id>`. Id torto não
// vira pedaço de endereço: cai na lista de cargos.
type Parametros = PageProps<"/empresa/cargos/[id]">["params"];

async function Desvio({ parametros }: { parametros: Parametros }) {
  return irParaConfiguracoes(async () =>
    enderecoNovoDoCargo((await parametros).id),
  );
}

export default function Pagina({ params }: PageProps<"/empresa/cargos/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio parametros={params} />
    </Suspense>
  );
}
