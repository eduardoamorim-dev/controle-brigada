import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { inspecaoSalva } from "@/modulos/rondas/consulta";
import Carregando from "../../../loading";

type Parametros = PageProps<"/rondas/inspecoes/[inspecao]">["params"];

// O histórico do equipamento sabe qual foi a inspeção, mas não de qual ronda.
async function Ir({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { inspecao } = await parametros;
  const salva = await inspecaoSalva(ator, inspecao);
  if (!salva) notFound();
  redirect(`/rondas/${salva.rondaId}/inspecoes/${salva.id}`);
  return null;
}

export default function Pagina({
  params,
}: PageProps<"/rondas/inspecoes/[inspecao]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Ir parametros={params} />
    </Suspense>
  );
}
