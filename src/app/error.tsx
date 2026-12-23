"use client";

// Pega o que o error.tsx de dentro não cobre: a entrada e o próprio menu
// da área logada.
import { ErroInesperado, type PropsDeErro } from "@/ui/erro-inesperado";

export default function Erro(props: PropsDeErro) {
  return (
    <main className="px-pagina">
      <ErroInesperado {...props} />
    </main>
  );
}
