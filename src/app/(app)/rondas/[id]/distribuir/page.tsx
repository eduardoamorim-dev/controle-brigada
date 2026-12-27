import { Suspense } from "react";
import Carregando from "../../../loading";
import { irParaAJanela } from "../../desvio-da-aba";

// O ENDEREÇO ANTIGO DE DISTRIBUIR. Hoje é uma janela sobre a página da ronda:
// este endereço só desvia para ela (`desvio-da-aba.ts`: a sessão primeiro,
// nada vai ao banco). Quem não distribui vê a ronda, sem a janela.

type Props = PageProps<"/rondas/[id]/distribuir">;

async function Desvio({ params, searchParams }: Props) {
  const { id } = await params;
  return irParaAJanela({ de: "distribuir", rondaId: id }, await searchParams);
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio {...props} />
    </Suspense>
  );
}
