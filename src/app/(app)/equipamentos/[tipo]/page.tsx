import { Suspense } from "react";
import Carregando from "../../loading";
import { irParaALista } from "./desvio";

// O ENDEREÇO ANTIGO DA LISTA POR TIPO (T-135c). Hoje há uma lista só, e o tipo
// é um filtro dela: /equipamentos/extintores leva a /equipamentos?tipo=extintor,
// com os filtros que o endereço antigo trazia. A conta está em desvio.ts: a
// sessão vem primeiro, e nada vai ao banco.

type Props = PageProps<"/equipamentos/[tipo]">;

async function Desvio({ params, searchParams }: Props): Promise<never> {
  return irParaALista(params, searchParams);
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Desvio {...props} />
    </Suspense>
  );
}
