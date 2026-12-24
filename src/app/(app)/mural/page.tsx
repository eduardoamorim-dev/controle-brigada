import { ListChecks, Megaphone, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { mural } from "@/modulos/mural/consulta";
import { AVISOS_POR_PAGINA } from "@/modulos/mural/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import Carregando from "../loading";
import { FocoAoChegar, LinkDePagina } from "../treinamentos/foco";
import { EtiquetaImportante, EtiquetaNaoLido, periodo } from "./textos";

export const metadata: Metadata = { title: "Mural" };

type Busca = PageProps<"/mural">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // Sem permissão também entra: o mural é de quem tem cargo no lugar do aviso.
  const { ator } = await exigirContexto();
  const pedido = (await busca).pagina;
  const pagina = Math.max(0, Math.trunc(Number(pedido) || 0));
  const { itens, total, temMais, podePublicar } = await mural(ator, pagina);
  const daPagina = (n: number) => (n > 0 ? `/mural?pagina=${n}` : "/mural");
  if (total > 0 && itens.length === 0) {
    redirect(daPagina(Math.ceil(total / AVISOS_POR_PAGINA) - 1));
  }
  // Não lidos primeiro; dentro de cada metade, a ordem do servidor
  // (importantes antes, o mais novo antes).
  const emOrdem = [...itens].sort(
    (a, b) => Number(Boolean(a.lidoEm)) - Number(Boolean(b.lidoEm)),
  );
  const secundario = classesDoBotao({ variante: "secundario" });

  return (
    <>
      <CabecalhoDaPagina
        titulo="Mural"
        primario={
          podePublicar
            ? {
                rotulo: "Novo aviso",
                href: "/mural/novo",
                icone: <Plus aria-hidden="true" />,
                cria: true,
              }
            : undefined
        }
        secundario={
          podePublicar
            ? {
                rotulo: "Avisos que cuido",
                href: "/mural/cuidar",
                icone: <ListChecks aria-hidden="true" />,
              }
            : undefined
        }
      />
      <FocoAoChegar key={pagina} onde="lista" />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        {itens.length === 0 ? (
          <EstadoVazio
            icone={Megaphone}
            titulo="Nenhum aviso no mural"
            texto="Quando houver um aviso para você, ele aparece aqui."
          >
            {podePublicar && (
              <Link
                href="/mural/novo"
                className={classesDoBotao({ tamanho: "grande" })}
              >
                Novo aviso
              </Link>
            )}
          </EstadoVazio>
        ) : (
          <ul aria-label="Avisos" className="divide-y divide-linha">
            {emOrdem.map((a) => (
              <li
                key={a.id}
                className="grid grid-cols-1 gap-2 py-4 wrap-anywhere"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {a.prioridade === "importante" && <EtiquetaImportante />}
                  {!a.lidoEm && <EtiquetaNaoLido mudou={a.mudouDepoisDeLido} />}
                </div>
                <Link
                  href={`/mural/${a.id}`}
                  className="flex min-h-12 items-center text-subtitulo underline underline-offset-4"
                >
                  {a.titulo}
                </Link>
                <p className="line-clamp-3 whitespace-pre-line">{a.texto}</p>
                <p className="text-texto-suave">
                  {a.lugar ?? "Empresa inteira"} · {periodo(a)}
                </p>
              </li>
            ))}
          </ul>
        )}
        {(pagina > 0 || temMais) && (
          <nav aria-label="Páginas" className="flex flex-wrap gap-3">
            {pagina > 0 && (
              <LinkDePagina href={daPagina(pagina - 1)} className={secundario}>
                Anteriores
              </LinkDePagina>
            )}
            {temMais && (
              <LinkDePagina href={daPagina(pagina + 1)} className={secundario}>
                Próximos
              </LinkDePagina>
            )}
          </nav>
        )}
      </div>
    </>
  );
}

export default function Pagina({ searchParams }: PageProps<"/mural">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
