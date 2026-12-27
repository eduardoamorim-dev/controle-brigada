import { Suspense } from "react";
import { enderecoNovoDosCargos } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { irParaConfiguracoes } from "../../configuracoes/desvio";
import Carregando from "../../loading";

// `/empresa/cargos` virou a aba Cargos e permissões de `/configuracoes`. Fica
// o desvio, para os links guardados.
async function Desvio() {
  return irParaConfiguracoes(enderecoNovoDosCargos);
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio />
    </Suspense>
  );
}
