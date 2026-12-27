import { Suspense } from "react";
import { enderecoNovoDosDados } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { irParaConfiguracoes } from "../../configuracoes/desvio";
import Carregando from "../../loading";

// `/empresa/dados` virou a aba Empresa de `/configuracoes`. Fica o desvio,
// para os links guardados.
async function Desvio() {
  return irParaConfiguracoes(enderecoNovoDosDados);
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio />
    </Suspense>
  );
}
