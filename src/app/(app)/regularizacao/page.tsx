import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../loading";
import { irParaPredios } from "../predios/destino";

export const metadata: Metadata = { title: "Prédios" };

type Props = PageProps<"/regularizacao">;

// Endereço antigo da Regularização, que os Alertas e o Início ainda escrevem:
// vai para a aba Documentos de Prédios, com os filtros dele.
async function Conteudo({ searchParams }: Props) {
  return irParaPredios(async () => ({ de: "regularizacao" }), searchParams);
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo {...props} />
    </Suspense>
  );
}
