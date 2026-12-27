import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../../../loading";
import { irParaPredios } from "../../../predios/destino";

export const metadata: Metadata = { title: "Adicionar edificação" };

type Props = PageProps<"/empresa/estrutura/nova">;

// Endereço antigo: agora é uma janela por cima da lista de Prédios.
async function Conteudo({ searchParams }: Props) {
  return irParaPredios(async () => ({ de: "nova" }), searchParams);
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo {...props} />
    </Suspense>
  );
}
