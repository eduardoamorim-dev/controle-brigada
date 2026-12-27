import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../../../loading";
import { irParaPredios } from "../../../predios/destino";

export const metadata: Metadata = { title: "Prédio" };

type Props = PageProps<"/empresa/estrutura/[id]">;

// Endereço antigo da edificação: agora é a aba dos locais na ficha do prédio.
async function Conteudo({ params }: Props) {
  return irParaPredios(async () => ({
    de: "edificacao",
    id: (await params).id,
  }));
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo {...props} />
    </Suspense>
  );
}
