import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { exigir } from "@/modulos/organizacoes/pode";
import { tiposDeTreinamento } from "@/modulos/treinamentos/consulta";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { protegido } from "../../protegido";
import { ListaDeTipos } from "./lista";

export const metadata: Metadata = { title: "Tipos de treinamento" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  // Os tipos são da empresa inteira.
  exigir(ator, "brigada.treinamentos", {});
  return (
    <LimparAoSair>
      <ListaDeTipos tipos={await tiposDeTreinamento(ator)} />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <ConteudoProtegido />
    </Suspense>
  );
}
