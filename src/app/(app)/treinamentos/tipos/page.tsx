import { Suspense } from "react";
import { enderecoNovoDosTipos } from "@/modulos/treinamentos/endereco";
import Carregando from "../../loading";
import { irParaTreinamentos } from "../destino";

async function Conteudo() {
  return irParaTreinamentos(enderecoNovoDosTipos);
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
