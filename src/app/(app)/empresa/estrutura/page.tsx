import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../../loading";
import { irParaPredios } from "../../predios/destino";

export const metadata: Metadata = { title: "Prédios" };

type Props = PageProps<"/empresa/estrutura">;

// Endereço antigo da Estrutura: agora é a lista de Prédios.
async function Conteudo({ searchParams }: Props) {
  return irParaPredios(async () => ({ de: "estrutura" }), searchParams);
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo {...props} />
    </Suspense>
  );
}
