import type { Metadata } from "next";
import { Suspense } from "react";
import { opcoesDaAta } from "@/modulos/atas/consulta";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FormularioDeAta } from "../formulario";

export const metadata: Metadata = { title: "Nova ata" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  // Null: a pessoa não cuida das atas em lugar nenhum.
  const opcoes = await opcoesDaAta(ator);
  if (!opcoes) return <SemAcesso />;
  return (
    <LimparAoSair>
      <CabecalhoDaPagina
        titulo="Nova ata"
        caminho={[{ href: "/atas", rotulo: "Atas" }]}
      />
      <FormularioDeAta opcoes={opcoes} hoje={hojeEmBrasilia()} />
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
