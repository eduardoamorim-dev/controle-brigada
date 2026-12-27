import { Suspense } from "react";
import Carregando from "../../../loading";
import { irParaAJanela } from "../../desvio-da-aba";

// O ENDEREÇO ANTIGO DE "MUDAR PROGRAMAÇÃO". Hoje é uma janela sobre a aba
// Programação: este endereço só desvia para ela (`desvio-da-aba.ts`: a sessão
// primeiro, nada vai ao banco). Quem não pode mudar vê a aba, sem a janela.

type Parametros = PageProps<"/rondas/programacao/[id]">["params"];

async function Desvio({ parametros }: { parametros: Parametros }) {
  const { id } = await parametros;
  return irParaAJanela({ de: "mudar", id });
}

export default function Pagina({
  params,
}: PageProps<"/rondas/programacao/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio parametros={params} />
    </Suspense>
  );
}
