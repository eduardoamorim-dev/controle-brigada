import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { temAlertas } from "@/modulos/alertas/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import Carregando from "../loading";
import { ABA_VENCIMENTOS } from "./vencimentos";

export const metadata: Metadata = { title: "Alertas" };

type Busca = PageProps<"/alertas">["searchParams"];

/**
 * A lista de alertas virou a aba "Vencimentos" do Início. Este endereço
 * continua valendo (está em links guardados e nas outras telas) e leva para
 * a aba com os mesmos filtros: assunto, quando, lugar, tipo e página. Quem
 * não tem Alertas cai no Início, sem a aba.
 */
async function Conteudo({ busca }: { busca: Busca }): Promise<never> {
  const { ator } = await exigirContexto();
  if (!temAlertas(ator)) redirect("/painel");
  const filtros = new URLSearchParams(
    Object.entries(await busca).flatMap(([k, v]) =>
      typeof v === "string" && k !== "aba" ? [[k, v]] : [],
    ),
  ).toString();
  redirect(filtros ? `${ABA_VENCIMENTOS}&${filtros}` : ABA_VENCIMENTOS);
}

export default function Pagina({ searchParams }: PageProps<"/alertas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
