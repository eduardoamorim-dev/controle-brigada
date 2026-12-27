import { Suspense } from "react";
import Carregando from "../../../../loading";
import { irParaAJanela } from "../../../desvio-da-aba";

// O ENDEREÇO ANTIGO DA INSPEÇÃO FEITA. Hoje é uma janela sobre a página da
// ronda: este endereço só desvia para ela (`desvio-da-aba.ts`: a sessão
// primeiro, nada vai ao banco). A página da ronda confere se a inspeção é
// mesmo desta ronda; se não for, abre sem a janela.

type Props = PageProps<"/rondas/[id]/inspecoes/[inspecao]">;

async function Desvio({ params, searchParams }: Props) {
  const { id, inspecao } = await params;
  return irParaAJanela(
    { de: "inspecao", rondaId: id, inspecaoId: inspecao },
    await searchParams,
  );
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio {...props} />
    </Suspense>
  );
}
