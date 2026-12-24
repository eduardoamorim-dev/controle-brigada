import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { classesDoBotao } from "@/ui/classes-botao";
import { TelaDeEstado } from "@/ui/tela-de-estado";

export const metadata: Metadata = { title: "Equipamento não encontrado" };

// A mesma tela para etiqueta que não existe, de outra empresa ou fora do
// alcance: ela não diz qual dos casos é.
export default function Pagina() {
  return (
    <main className="flex min-h-dvh items-center px-pagina">
      <TelaDeEstado
        icone={SearchX}
        titulo="Equipamento não encontrado"
        texto="Esta etiqueta não é de um equipamento que você pode ver. Confira se ela é da sua empresa. Se for, avise o chefe de brigada."
      >
        <Link href="/painel" className={classesDoBotao({ tamanho: "grande" })}>
          Ir para o Painel
        </Link>
      </TelaDeEstado>
    </main>
  );
}
