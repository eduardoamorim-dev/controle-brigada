import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../../../../loading";
import { irParaPredios } from "../../../../predios/destino";

export const metadata: Metadata = { title: "Criar vários andares" };

type Props = PageProps<"/empresa/estrutura/[id]/andares">;

// Endereço antigo: agora é uma janela na ficha do prédio.
async function Conteudo({ params }: Props) {
  return irParaPredios(async () => ({
    de: "andares",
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
