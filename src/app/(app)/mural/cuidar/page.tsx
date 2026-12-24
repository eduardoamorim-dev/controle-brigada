import { Megaphone, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { avisosQueCuido } from "@/modulos/mural/consulta";
import { AVISOS_POR_PAGINA } from "@/modulos/mural/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FocoAoChegar, LinkDePagina } from "../../treinamentos/foco";
import {
  EtiquetaDaSituacao,
  EtiquetaImportante,
  leram,
  periodo,
} from "../textos";

export const metadata: Metadata = { title: "Avisos que cuido" };

type Busca = PageProps<"/mural/cuidar">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  const pedido = (await busca).pagina;
  const pagina = Math.max(0, Math.trunc(Number(pedido) || 0));
  const dados = await avisosQueCuido(ator, pagina);
  if (!dados) return <SemAcesso />;
  const { itens, total, temMais } = dados;
  const daPagina = (n: number) =>
    n > 0 ? `/mural/cuidar?pagina=${n}` : "/mural/cuidar";
  if (total > 0 && itens.length === 0) {
    redirect(daPagina(Math.ceil(total / AVISOS_POR_PAGINA) - 1));
  }
  const secundario = classesDoBotao({ variante: "secundario" });

  return (
    <>
      <CabecalhoDaPagina
        titulo="Avisos que cuido"
        caminho={[{ href: "/mural", rotulo: "Mural" }]}
        primario={{
          rotulo: "Novo aviso",
          href: "/mural/novo",
          icone: <Plus aria-hidden="true" />,
          cria: true,
        }}
      />
      <FocoAoChegar key={pagina} onde="lista" />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        {itens.length === 0 ? (
          <EstadoVazio
            icone={Megaphone}
            titulo="Nenhum aviso publicado"
            texto="O que você publicar aparece aqui, com quantos leram."
          >
            <Link
              href="/mural/novo"
              className={classesDoBotao({ tamanho: "grande" })}
            >
              Novo aviso
            </Link>
          </EstadoVazio>
        ) : (
          <ul aria-label="Avisos que cuido" className="divide-y divide-linha">
            {itens.map((a) => (
              <li
                key={a.id}
                className="grid grid-cols-1 gap-2 py-4 wrap-anywhere"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <EtiquetaDaSituacao situacao={a.situacao} />
                  {a.prioridade === "importante" && <EtiquetaImportante />}
                </div>
                <Link
                  href={`/mural/${a.id}`}
                  className="flex min-h-12 items-center text-subtitulo underline underline-offset-4"
                >
                  {a.titulo}
                </Link>
                <p className="text-texto-suave">
                  {a.lugar ?? "Empresa inteira"} · {periodo(a)}
                </p>
                <p>
                  {leram(a.leituras)}
                  {a.leiturasAntesDaEdicao > 0 &&
                    ` · ${leram(a.leiturasAntesDaEdicao)} só antes da edição`}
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

export default function Pagina({ searchParams }: PageProps<"/mural/cuidar">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
