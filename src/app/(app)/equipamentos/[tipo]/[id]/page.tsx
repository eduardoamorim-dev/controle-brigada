import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  enderecoDaLista,
  LISTA_SEM_FILTRO,
} from "@/modulos/equipamentos/endereco-da-lista";
import { ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import Carregando from "../../../loading";

// O ENDEREÇO ANTIGO DA FICHA (T-135b). O equipamento agora abre em janela, por
// cima da lista; este endereço continua valendo (está em etiquetas impressas,
// alertas, auditoria e favoritos) e leva para a lista com a janela aberta.
// Aqui não se lê nada do banco: a sessão, a permissão e o alcance são
// conferidos em /equipamentos, que é quem lê o equipamento. O id só entra no
// endereço novo; se não for um id, a lista o ignora e abre sem janela.

type Busca = PageProps<"/equipamentos/[tipo]/[id]">["searchParams"];
type Parametros = PageProps<"/equipamentos/[tipo]/[id]">["params"];

async function Desvio({
  parametros,
  busca,
}: {
  parametros: Parametros;
  busca: Busca;
}): Promise<never> {
  const { id } = await parametros;
  // Veio de uma etiqueta: o código do QR segue junto, para "Inspecionar
  // agora" continuar sendo o primeiro botão.
  const lido = (await busca).etiqueta;
  const lista = enderecoDaLista({ ...LISTA_SEM_FILTRO, item: id });
  redirect(
    ehCodigoDoQr(lido)
      ? `${lista}${lista.includes("?") ? "&" : "?"}etiqueta=${encodeURIComponent(lido)}`
      : lista,
  );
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
