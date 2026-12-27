import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import Carregando from "../../loading";
import { tipoDoEndereco } from "../tipos";
import { enderecoNovoDaLista } from "./desvio";

// O ENDEREÇO ANTIGO DA LISTA POR TIPO (T-135c). Hoje há uma lista só, e o tipo
// é um filtro dela: /equipamentos/extintores leva a /equipamentos?tipo=extintor,
// com os filtros que o endereço antigo trazia (ver desvio.ts). Aqui não se lê
// nada do banco: a sessão e a permissão são conferidas em /equipamentos.

type Props = PageProps<"/equipamentos/[tipo]">;

async function Desvio({ params, searchParams }: Props): Promise<never> {
  const tipo = tipoDoEndereco((await params).tipo);
  // "importar" e "etiquetas" têm página própria; o resto que não é tipo, 404.
  if (!tipo) notFound();
  redirect(enderecoNovoDaLista(tipo, await searchParams));
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Desvio {...props} />
    </Suspense>
  );
}
