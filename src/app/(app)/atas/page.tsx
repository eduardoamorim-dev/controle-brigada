import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { listarAtas } from "@/modulos/atas/consulta";
import { enderecoDeAtas, lerEstadoDeAtas } from "@/modulos/atas/endereco";
import { ATAS_POR_PAGINA } from "@/modulos/atas/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { ListaDeAtas } from "./lista-de-atas";

export const metadata: Metadata = { title: "Atas" };

type Busca = PageProps<"/atas">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md). Sem permissão também
  // entra: cada um vê as atas de que participa.
  const { ator } = await exigirContexto();
  // Do endereço sai só o que a lista conhece; a consulta corta pelo alcance.
  const estado = lerEstadoDeAtas(await busca);
  const resultado = await listarAtas(ator, {
    situacao: estado.situacao ?? undefined,
    meus: estado.meus,
    pagina: estado.pagina,
  });
  // Página além do fim (a lista encolheu, ou o endereço é velho): vai para a
  // última que existe, com os mesmos filtros.
  if (estado.pagina > 0 && resultado.itens.length === 0) {
    redirect(
      enderecoDeAtas({
        ...estado,
        pagina: Math.max(0, Math.ceil(resultado.total / ATAS_POR_PAGINA) - 1),
      }),
    );
  }
  return (
    <ListaDeAtas
      estado={estado}
      resultado={resultado}
      porPagina={ATAS_POR_PAGINA}
    />
  );
}

function Esperando() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando />
      <div className="mt-4 grid animate-pulse grid-cols-1 gap-4">
        <div className="h-comando w-64 max-w-full rounded-controle bg-recuado" />
        <div className="h-96 rounded-cartao border border-borda bg-recuado" />
      </div>
    </div>
  );
}

export default function Pagina({ searchParams }: PageProps<"/atas">) {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
