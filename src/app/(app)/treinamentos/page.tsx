import { CalendarClock, GraduationCap, Plus, Tags } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import {
  listarTreinamentos,
  opcoesDoTreinamento,
  tiposDeTreinamento,
} from "@/modulos/treinamentos/consulta";
import { TREINAMENTOS_POR_PAGINA } from "@/modulos/treinamentos/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { dataPorExtenso } from "../equipamentos/textos";
import Carregando from "../loading";
import { FiltrosNoEndereco } from "../rondas/filtros";
import { ConfirmarPresenca } from "./confirmar";
import { FocoAoChegar, LinkDePagina } from "./foco";
import { EtiquetaDoTreinamento, horas, SITUACAO_NA_TELA } from "./textos";

export const metadata: Metadata = { title: "Treinamentos" };

type Busca = PageProps<"/treinamentos">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // Sem permissão também entra: cada um vê os próprios treinamentos.
  const { ator } = await exigirContexto();
  const pedido = await busca;
  const um = (nome: string) => {
    const v = pedido[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const pagina = Math.max(0, Math.trunc(Number(um("pagina")) || 0));
  const filtros = {
    tipoId: um("tipo"),
    situacao: um("situacao"),
    meus: um("meus") === "1",
  };
  const [{ itens, total, temMais }, tipos, opcoes] = await Promise.all([
    listarTreinamentos(ator, { ...filtros, pagina }),
    tiposDeTreinamento(ator),
    opcoesDoTreinamento(ator),
  ]);
  const vejoOutros = Boolean(opcoes) || pode(ator, "brigada.ver");
  const filtrando = Boolean(filtros.tipoId || filtros.situacao || filtros.meus);
  const hoje = hojeEmBrasilia();
  const daPagina = (n: number) => {
    const q = new URLSearchParams();
    for (const nome of ["tipo", "situacao", "meus"]) {
      const v = um(nome);
      if (v) q.set(nome, v);
    }
    if (n > 0) q.set("pagina", String(n));
    return `/treinamentos?${q}`;
  };
  // Além do fim (link antigo, turma que mudou): vai para a última que existe.
  if (total > 0 && itens.length === 0) {
    redirect(daPagina(Math.ceil(total / TREINAMENTOS_POR_PAGINA) - 1));
  }
  const secundario = classesDoBotao({ variante: "secundario" });

  return (
    <>
      <CabecalhoDaPagina
        titulo="Treinamentos"
        primario={
          opcoes
            ? {
                rotulo: "Novo treinamento",
                href: "/treinamentos/novo",
                icone: <Plus aria-hidden="true" />,
                cria: true,
              }
            : undefined
        }
        secundario={{
          rotulo: "Vencimentos",
          href: "/treinamentos/vencimentos",
          icone: <CalendarClock aria-hidden="true" />,
        }}
        mais={
          opcoes?.editarTipos
            ? [
                {
                  rotulo: "Tipos de treinamento",
                  href: "/treinamentos/tipos",
                  icone: <Tags aria-hidden="true" />,
                },
              ]
            : []
        }
      />
      <FocoAoChegar key={pagina} onde="lista" />
      <div className="mt-secao grid grid-cols-1 gap-secao">
        <FiltrosNoEndereco
          largura="md:max-w-[52rem]"
          filtros={[
            {
              nome: "tipo",
              rotulo: "Tipo",
              valor: filtros.tipoId ?? "",
              opcoes: [
                { valor: "", rotulo: "Todos" },
                ...tipos.map((t) => ({ valor: t.id, rotulo: t.nome })),
              ],
            },
            {
              nome: "situacao",
              rotulo: "Situação",
              valor: filtros.situacao ?? "",
              opcoes: [
                { valor: "", rotulo: "Todas" },
                ...Object.entries(SITUACAO_NA_TELA).map(([valor, rotulo]) => ({
                  valor,
                  rotulo,
                })),
              ],
            },
            ...(vejoOutros
              ? [
                  {
                    nome: "meus",
                    rotulo: "Mostrar",
                    valor: filtros.meus ? "1" : "",
                    opcoes: [
                      { valor: "", rotulo: "Todos que posso ver" },
                      { valor: "1", rotulo: "Só os meus" },
                    ],
                  },
                ]
              : []),
          ]}
        />
        {itens.length === 0 ? (
          <EstadoVazio
            icone={GraduationCap}
            titulo={
              filtrando
                ? "Nenhum treinamento com estes filtros"
                : "Nenhum treinamento ainda"
            }
            texto={
              filtrando
                ? "Mude os filtros."
                : opcoes
                  ? "Crie o primeiro em Novo treinamento."
                  : "Os treinamentos em que você entrar aparecem aqui."
            }
          />
        ) : (
          <ul
            aria-label={`${total} treinamentos`}
            className="-mx-pagina border-t border-linha"
          >
            {itens.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-linha px-pagina py-3"
              >
                <div className="min-w-0 flex-1 basis-64 text-corpo wrap-anywhere">
                  <Link
                    href={`/treinamentos/${t.id}`}
                    className="link-sublinhado font-medium"
                  >
                    {t.tipo}, {dataPorExtenso(t.data)}
                  </Link>
                  <p className="text-texto-suave">
                    {[
                      t.lugar ?? "Empresa inteira",
                      horas(t.cargaHoraria),
                      t.participantes === null
                        ? null
                        : `${t.presentes} ${t.presentes === 1 ? "presente" : "presentes"} de ${t.participantes}`,
                      !t.participo
                        ? null
                        : t.minhaPresenca === "presente"
                          ? "Sua presença está marcada"
                          : t.minhaPresenca === "ausente"
                            ? "Sua falta está marcada"
                            : "Você está na lista",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <EtiquetaDoTreinamento situacao={t.situacao} />
                {t.participo &&
                  t.situacao === "aberto" &&
                  t.minhaPresenca === null &&
                  t.data <= hoje && <ConfirmarPresenca id={t.id} />}
              </li>
            ))}
          </ul>
        )}
        {(pagina > 0 || temMais) && (
          <nav aria-label="Páginas" className="flex gap-3">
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

export default function Pagina({ searchParams }: PageProps<"/treinamentos">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
