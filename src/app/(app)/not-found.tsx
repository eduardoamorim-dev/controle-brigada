import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoDeEstado } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { TelaDeEstado } from "@/ui/tela-de-estado";

export const metadata: Metadata = { title: "Página não encontrada" };

// O `notFound()` de uma página de dentro: a pessoa continua com o menu.
export default function NaoEncontrada() {
  return (
    <>
      <CabecalhoDeEstado />
      <TelaDeEstado
        icone={SearchX}
        titulo="Página não encontrada"
        texto="O endereço não existe ou mudou de lugar."
      >
        <Link href="/painel" className={classesDoBotao({ tamanho: "grande" })}>
          Voltar ao painel
        </Link>
      </TelaDeEstado>
    </>
  );
}
