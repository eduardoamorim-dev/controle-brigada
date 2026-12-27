import { Suspense } from "react";
import Carregando from "../../loading";
import { irParaAAba } from "../desvio-da-aba";

// O ENDEREÇO ANTIGO DA LISTA DE CHECKLISTS. Hoje é uma aba de `/rondas`: este endereço só
// desvia para ela, para os links guardados continuarem abrindo. A conta está
// em `desvio-da-aba.ts`: a sessão vem primeiro e nada vai ao banco.

async function Desvio(): Promise<never> {
  return irParaAAba("checklists");
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio />
    </Suspense>
  );
}
