import type { Metadata } from "next";
import { Suspense } from "react";
import Carregando from "../loading";
import { irParaPessoas } from "./destino";

export const metadata: Metadata = { title: "Brigada" };

// Endereço antigo de "Brigada por lugar": agora é a aba "Brigada" de Pessoas.
async function Conteudo() {
  return irParaPessoas();
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
