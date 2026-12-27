import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../../loading";
import { irParaPessoas } from "../destino";

export const metadata: Metadata = { title: "Brigada" };

type Busca = PageProps<"/brigada/pessoas">["searchParams"];

// Endereço antigo de "Pessoas do lugar": o lugar, o cargo e a busca seguem
// para os filtros da lista. A chave do prédio mudou de nome.
async function Conteudo({ busca }: { busca: Busca }) {
  const q = await busca;
  return irParaPessoas({
    unidade: q.unidade,
    predio: q.edificacao,
    cargo: q.cargo,
    busca: q.busca,
  });
}

export default function Pagina({ searchParams }: { searchParams: Busca }) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
