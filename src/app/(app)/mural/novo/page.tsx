import type { Metadata } from "next";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { opcoesDoAviso } from "@/modulos/mural/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FormularioDeAviso } from "../formulario";

export const metadata: Metadata = { title: "Novo aviso" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  const opcoes = await opcoesDoAviso(ator);
  if (!opcoes) return <SemAcesso />;
  return (
    <LimparAoSair>
      <CabecalhoDaPagina
        titulo="Novo aviso"
        caminho={[{ href: "/mural", rotulo: "Mural" }]}
      />
      <FormularioDeAviso opcoes={opcoes} hoje={hojeEmBrasilia()} />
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
