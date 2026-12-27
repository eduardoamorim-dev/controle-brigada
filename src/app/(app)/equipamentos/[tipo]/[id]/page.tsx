import { Suspense } from "react";
import Carregando from "../../../loading";
import { irParaAJanela } from "./desvio";

// O ENDEREÇO ANTIGO DA FICHA (T-135b). O equipamento agora abre em janela, por
// cima da lista; este endereço continua valendo (está em etiquetas impressas,
// alertas, auditoria e favoritos) e leva para a lista com a janela aberta.
// A conta está em desvio.ts: a sessão vem primeiro, e nada vai ao banco.

type Busca = PageProps<"/equipamentos/[tipo]/[id]">["searchParams"];
type Parametros = PageProps<"/equipamentos/[tipo]/[id]">["params"];

async function Desvio({
  parametros,
  busca,
}: {
  parametros: Parametros;
  busca: Busca;
}): Promise<never> {
  return irParaAJanela(parametros, busca);
}

export default function Pagina({
  params,
  searchParams,
}: PageProps<"/equipamentos/[tipo]/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Desvio parametros={params} busca={searchParams} />
    </Suspense>
  );
}
