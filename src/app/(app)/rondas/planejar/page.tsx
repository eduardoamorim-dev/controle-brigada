import { Suspense } from "react";
import Carregando from "../../loading";
import { irParaAJanela } from "../desvio-da-aba";

// O ENDEREÇO ANTIGO DE PLANEJAR. Hoje é uma janela sobre `/rondas`: este
// endereço só desvia para ela, para os links guardados continuarem abrindo.
// A conta está em `desvio-da-aba.ts`: a sessão vem primeiro e nada vai ao
// banco. Quem não planeja vê a lista, sem a janela.

async function Desvio(): Promise<never> {
  return irParaAJanela({ de: "planejar" });
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio />
    </Suspense>
  );
}
