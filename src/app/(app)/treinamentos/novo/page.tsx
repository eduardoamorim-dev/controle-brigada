import type { Metadata } from "next";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { opcoesDoTreinamento } from "@/modulos/treinamentos/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FormularioDeTreinamento } from "../formulario";

export const metadata: Metadata = { title: "Novo treinamento" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  const opcoes = await opcoesDoTreinamento(ator);
  if (!opcoes) return <SemAcesso />;
  return (
    <LimparAoSair>
      <CabecalhoDaPagina
        titulo="Novo treinamento"
        caminho={[{ href: "/treinamentos", rotulo: "Treinamentos" }]}
      />
      <FormularioDeTreinamento
        opcoes={opcoes}
        hoje={hojeEmBrasilia()}
        semVerBrigada={!pode(ator, "brigada.ver")}
      />
    </LimparAoSair>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
