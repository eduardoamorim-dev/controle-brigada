import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { abasDeConfiguracoes } from "@/modulos/organizacoes/abas-de-configuracoes";
import { lerEstadoDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { AbaAuditoria } from "./aba-auditoria";
import { AbaCargos } from "./aba-cargos";
import { AbaEmpresa } from "./aba-empresa";

export const metadata: Metadata = { title: "Configurações" };

// A TELA DE CONFIGURAÇÕES, com três abas: Empresa, Cargos e permissões e
// Auditoria. A aba mora no endereço (`?aba=`), lido pelo leitor do módulo:
// valor torto cai em Empresa. Quem diz quais abas a pessoa vê é
// `abasDeConfiguracoes`, a mesma função dos desvios e do menu. Quem pede uma
// aba que não vê recebe a primeira que pode; quem não vê nenhuma, "Você não
// tem acesso".
//
// Cada aba é um componente do servidor que lê só o que mostra. As leituras do
// módulo recusam com erro quem não pode: por isso a página confere antes e
// chama só a da aba aberta.

type Busca = PageProps<"/configuracoes">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  const estado = lerEstadoDeConfiguracoes(await busca);
  const { abas, mostrar } = abasDeConfiguracoes(ator);
  const aba = mostrar(estado.aba);
  if (aba === null) return <SemAcesso />;

  if (aba === "cargos") return <AbaCargos abas={abas} />;
  if (aba === "auditoria") {
    return <AbaAuditoria abas={abas} pedidos={estado.filtros} />;
  }
  return <AbaEmpresa abas={abas} />;
}

export default function Pagina({ searchParams }: PageProps<"/configuracoes">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
