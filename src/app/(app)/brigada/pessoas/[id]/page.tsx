import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../../../loading";
import { irParaPessoas } from "../../destino";

export const metadata: Metadata = { title: "Brigada" };

type Rota = PageProps<"/brigada/pessoas/[id]">["params"];

// Endereço antigo da ficha: a lista abre com a janela da pessoa. Esta página
// não lê a ficha: quem lê é a janela, pela ação, depois de montada. Assim a
// pré-busca do Next não abre ficha nem grava auditoria por conta própria.
async function Conteudo({ rota }: { rota: Rota }) {
  const { id } = await rota;
  return irParaPessoas({ pessoa: id });
}

export default function Pagina({ params }: { params: Rota }) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo rota={params} />
    </Suspense>
  );
}
