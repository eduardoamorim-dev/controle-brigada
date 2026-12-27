import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { abasDeRondas } from "@/modulos/rondas/abas";
import { lerEstadoDeRondas } from "@/modulos/rondas/endereco";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { AbaChecklists } from "./aba-checklists";
import { AbaProgramacao } from "./aba-programacao";
import { AbaRondas } from "./aba-rondas";

export const metadata: Metadata = { title: "Rondas" };

// A TELA DE RONDAS, com três abas: Rondas, Programação e Checklists. A aba
// mora no endereço (`?aba=`), lido pelo leitor do módulo: valor torto cai em
// Rondas. Quem diz quais abas a pessoa vê é `abasDeRondas`, a mesma função
// dos desvios e do menu. Quem pede uma aba que não vê recebe a primeira que
// pode; quem não vê nenhuma, "Você não tem acesso".
//
// Cada aba é um componente do servidor que lê só o que mostra e confere a
// própria permissão de novo.

type Busca = PageProps<"/rondas">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  const estado = lerEstadoDeRondas(await busca);
  const { abas, mostrar } = abasDeRondas(ator);
  const aba = mostrar(estado.aba);
  if (aba === null) return <SemAcesso />;

  // A aba mostrada pode não ser a pedida (quem não vê a pedida cai na
  // primeira que pode): os links e as janelas partem da que está na tela.
  if (aba === "programacao") {
    return <AbaProgramacao estado={{ ...estado, aba }} abas={abas} />;
  }
  if (aba === "checklists") return <AbaChecklists abas={abas} />;
  return <AbaRondas estado={{ ...estado, aba }} abas={abas} />;
}

export default function Pagina({ searchParams }: PageProps<"/rondas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
