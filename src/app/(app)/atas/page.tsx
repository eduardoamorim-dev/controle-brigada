import { FileSignature, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listarAtas } from "@/modulos/atas/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { dataPorExtenso } from "../equipamentos/textos";
import Carregando from "../loading";
import { FiltrosNoEndereco } from "../rondas/filtros";
import {
  EtiquetaDaAta,
  nomeDaAta,
  quantas,
  SITUACAO_NA_TELA,
  type Situacao,
} from "./textos";

export const metadata: Metadata = { title: "Atas" };

type Busca = PageProps<"/atas">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // Sem permissão também entra: cada um vê as atas de que participa.
  const { ator } = await exigirContexto();
  const pedido = await busca;
  const um = (nome: string) => {
    const v = pedido[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const pagina = Math.max(0, Math.trunc(Number(um("pagina")) || 0));
  const filtros = { situacao: um("situacao"), meus: um("meus") === "1" };
  const { itens, total, temMais, podeCriar } = await listarAtas(ator, {
    ...filtros,
    pagina,
  });
  const vejoOutras = podeCriar || pode(ator, "brigada.ver");
  const filtrando = Boolean(filtros.situacao || filtros.meus);
  // Rascunho só aparece para quem cuida: aos outros o filtro não o oferece.
  const situacoes = (Object.keys(SITUACAO_NA_TELA) as Situacao[]).filter(
    (s) => podeCriar || s !== "rascunho",
  );
  const daPagina = (n: number) => {
    const q = new URLSearchParams();
    for (const nome of ["situacao", "meus"]) {
      const v = um(nome);
      if (v) q.set(nome, v);
    }
    if (n > 0) q.set("pagina", String(n));
    return `/atas?${q}`;
  };
  const secundario = classesDoBotao({ variante: "secundario" });

  return (
    <>
      <CabecalhoDaPagina
        titulo="Atas"
        primario={
          podeCriar
            ? {
                rotulo: "Nova ata",
                href: "/atas/nova",
                icone: <Plus aria-hidden="true" />,
                cria: true,
              }
            : undefined
        }
      />
      <div className="mt-secao grid grid-cols-1 gap-secao">
        <FiltrosNoEndereco
          filtros={[
            {
              nome: "situacao",
              rotulo: "Situação",
              valor: filtros.situacao ?? "",
              opcoes: [
                { valor: "", rotulo: "Todas" },
                ...situacoes.map((valor) => ({
                  valor,
                  rotulo: SITUACAO_NA_TELA[valor],
                })),
              ],
            },
            ...(vejoOutras
              ? [
                  {
                    nome: "meus",
                    rotulo: "Mostrar",
                    valor: filtros.meus ? "1" : "",
                    opcoes: [
                      { valor: "", rotulo: "Todas que posso ver" },
                      { valor: "1", rotulo: "Só as minhas" },
                    ],
                  },
                ]
              : []),
          ]}
        />
        {itens.length === 0 ? (
          <EstadoVazio
            icone={FileSignature}
            // Página além do fim (endereço antigo ou digitado): há atas, só
            // não nesta página.
            titulo={
              pagina > 0
                ? "Esta página não tem atas"
                : filtrando
                  ? "Nenhuma ata com estes filtros"
                  : "Nenhuma ata ainda"
            }
            texto={
              pagina > 0
                ? "Volte para a primeira página."
                : filtrando
                  ? "Mude os filtros."
                  : podeCriar
                    ? "Crie a primeira em Nova ata."
                    : "As atas das reuniões de que você participar aparecem aqui."
            }
          />
        ) : (
          // As que esperam a assinatura da pessoa já vêm primeiro do servidor.
          <ul
            aria-label={quantas(total, "ata")}
            className="-mx-pagina border-t border-linha"
          >
            {itens.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-linha px-pagina py-3"
              >
                <div className="min-w-0 flex-1 basis-64 text-corpo wrap-anywhere">
                  <Link
                    href={`/atas/${a.id}`}
                    className="link-sublinhado font-medium"
                  >
                    {nomeDaAta(a.numero, a.titulo)}
                  </Link>
                  <p className="text-texto-suave">
                    {[
                      dataPorExtenso(a.data),
                      a.lugar ?? "Empresa inteira",
                      a.participantes === null || a.situacao === "rascunho"
                        ? null
                        : `Assinaram ${a.assinaturas ?? 0} de ${a.participantes}`,
                      a.faltaMinhaAssinatura
                        ? "Falta a sua assinatura"
                        : // Na cancelada não se sabe daqui qual versão a pessoa
                          // assinou: a lista só diz que ela participa.
                          a.participo && a.situacao === "publicada"
                          ? "Você assinou"
                          : a.participo && a.situacao === "cancelada"
                            ? "Você participa"
                            : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <EtiquetaDaAta situacao={a.situacao} />
                {/* Assina-se depois de ler: o botão leva ao texto. Para quem
                    cuida, o vermelho da tela é "Nova ata": aqui fica neutro. */}
                {a.faltaMinhaAssinatura && (
                  <Link
                    href={`/atas/${a.id}`}
                    className={classesDoBotao({
                      variante: podeCriar ? "secundario" : "primario",
                      className: "max-md:basis-full",
                    })}
                    aria-label={`Ler e assinar: ${nomeDaAta(a.numero, a.titulo)}`}
                  >
                    <FileSignature className="size-5" aria-hidden="true" />
                    Ler e assinar
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        {(pagina > 0 || temMais) && (
          <nav aria-label="Páginas" className="flex gap-3">
            {/* Além do fim, a página de antes também estaria vazia. */}
            {pagina > 0 && itens.length === 0 && (
              <Link href={daPagina(0)} className={secundario}>
                Primeira página
              </Link>
            )}
            {pagina > 0 && itens.length > 0 && (
              <Link href={daPagina(pagina - 1)} className={secundario}>
                Anteriores
              </Link>
            )}
            {temMais && (
              <Link href={daPagina(pagina + 1)} className={secundario}>
                Próximas
              </Link>
            )}
          </nav>
        )}
      </div>
    </>
  );
}

export default function Pagina({ searchParams }: PageProps<"/atas">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
