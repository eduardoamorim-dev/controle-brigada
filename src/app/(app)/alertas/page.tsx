import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { temAlertas } from "@/modulos/alertas/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { lerPedido, naAbaVencimentos } from "./endereco";

export const metadata: Metadata = { title: "Alertas" };

type Busca = PageProps<"/alertas">["searchParams"];

/**
 * A lista de alertas virou a aba "Vencimentos" do Início. Este endereço
 * continua valendo (está em links guardados e nas outras telas) e leva para
 * a aba com os filtros que a lista conhece: assunto, quando, tipo, lugar e
 * página. O que mais vier no endereço é descartado pelo leitor. Quem não
 * tem Alertas vê o aviso de sempre: "Você não tem acesso a esta página".
 */
async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  if (!temAlertas(ator)) return <SemAcesso />;
  const { pedido, pagina } = lerPedido(await busca);
  redirect(naAbaVencimentos(pedido, pagina));
}

export default function Pagina({ searchParams }: PageProps<"/alertas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
