import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { classesDoBotao } from "@/ui/classes-botao";
import { TelaDeEstado } from "@/ui/tela-de-estado";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NaoEncontrada() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-pagina">
      <TelaDeEstado
        icone={SearchX}
        titulo="Página não encontrada"
        texto="O endereço não existe ou mudou de lugar."
      >
        <Link href="/" className={classesDoBotao({ tamanho: "grande" })}>
          Ir para o início
        </Link>
      </TelaDeEstado>
    </main>
  );
}
