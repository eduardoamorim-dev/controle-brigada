import { CircleCheck, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DO_TIPO, TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { listarNaoConformidades } from "@/modulos/rondas/consulta";
import {
  GRAVIDADES,
  type Gravidade,
  type SituacaoDaNc,
} from "@/modulos/rondas/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { dataPorExtenso } from "../equipamentos/textos";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { FiltrosDasNc } from "./filtros";
import {
  EtiquetaDaGravidade,
  GRAVIDADE_NA_TELA,
  SITUACAO_NA_TELA,
} from "./textos";

export const metadata: Metadata = { title: "Não-conformidades" };

type Busca = PageProps<"/nao-conformidades">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  if (!pode(ator, "nao_conformidades.ver")) return <SemAcesso />;
  const pedido = await busca;
  const um = (nome: string) => {
    const v = pedido[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const pagina = Number(um("pagina")) || 0;
  const escolhas = {
    situacao: um("situacao"),
    gravidade: um("gravidade"),
    tipo: um("tipo"),
    unidadeId: um("unidade"),
    edificacaoId: um("edificacao"),
    responsavelId: um("responsavel"),
  };
  const atalhos = {
    minhas: um("minhas") === "1",
    vencidas: um("vencidas") === "1",
    semResponsavel: um("sem_responsavel") === "1",
  };
  const { itens, temMais, numeros, opcoes } = await listarNaoConformidades(
    ator,
    { ...escolhas, ...atalhos, busca: um("busca"), pagina },
  );
  const ativos = Object.values(escolhas).filter(Boolean).length;
  const filtrando =
    ativos > 0 || Object.values(atalhos).some(Boolean) || Boolean(um("busca"));

  const comTodos = (
    nome: string,
    rotulo: string,
    todos: string,
    valor: string | undefined,
    lista: { valor: string; rotulo: string }[],
  ) => ({
    nome,
    rotulo,
    valor: valor ?? "",
    opcoes: [{ valor: "", rotulo: todos }, ...lista],
  });
  const filtros = [
    comTodos(
      "situacao",
      "Situação",
      "Abertas e em atendimento",
      escolhas.situacao,
      Object.entries(SITUACAO_NA_TELA).map(([valor, rotulo]) => ({
        valor,
        rotulo,
      })),
    ),
    comTodos(
      "gravidade",
      "Gravidade",
      "Todas",
      escolhas.gravidade,
      GRAVIDADES.map((g) => ({ valor: g, rotulo: GRAVIDADE_NA_TELA[g] })),
    ),
    comTodos(
      "tipo",
      "Tipo",
      "Todos",
      escolhas.tipo,
      TIPOS.map((t) => ({ valor: t, rotulo: DO_TIPO[t].nome })),
    ),
    ...(opcoes.unidades.length > 1
      ? [
          comTodos(
            "unidade",
            "Unidade",
            "Todas",
            escolhas.unidadeId,
            opcoes.unidades.map((u) => ({ valor: u.id, rotulo: u.nome })),
          ),
        ]
      : []),
    ...(opcoes.edificacoes.length > 1
      ? [
          comTodos(
            "edificacao",
            "Edificação",
            "Todas",
            escolhas.edificacaoId,
            opcoes.edificacoes.map((e) => ({ valor: e.id, rotulo: e.nome })),
          ),
        ]
      : []),
    ...(opcoes.responsaveis.length > 0
      ? [
          comTodos(
            "responsavel",
            "Responsável",
            "Qualquer pessoa",
            escolhas.responsavelId,
            opcoes.responsaveis.map((r) => ({ valor: r.id, rotulo: r.nome })),
          ),
        ]
      : []),
  ];

  const links = [
    numeros.vencidas > 0 && {
      chave: "vencidas",
      ligado: atalhos.vencidas,
      rotulo: `${numeros.vencidas} com prazo vencido`,
    },
    numeros.semResponsavel > 0 && {
      chave: "sem_responsavel",
      ligado: atalhos.semResponsavel,
      rotulo: `${numeros.semResponsavel} sem responsável`,
    },
    numeros.comigo > 0 && {
      chave: "minhas",
      ligado: atalhos.minhas,
      rotulo: `${numeros.comigo} comigo`,
    },
  ].filter((l) => l !== false);

  return (
    <>
      <CabecalhoDaPagina titulo="Não-conformidades" />
      <div className="mt-secao grid grid-cols-1 gap-secao">
        {links.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {links.map((l) => (
              <li key={l.chave}>
                <Link
                  href={
                    l.ligado
                      ? "/nao-conformidades"
                      : `/nao-conformidades?${l.chave}=1`
                  }
                  aria-current={l.ligado ? "true" : undefined}
                  className={classesDoBotao({
                    variante: "secundario",
                    className: l.ligado ? "border-2 border-texto" : undefined,
                  })}
                >
                  {l.rotulo}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <FiltrosDasNc
          busca={um("busca") ?? ""}
          filtros={filtros}
          ativos={ativos}
        />
        {itens.length === 0 ? (
          filtrando ? (
            <EstadoVazio
              icone={SearchX}
              titulo="Nenhuma não-conformidade com estes filtros"
              texto="Mude a busca ou os filtros."
            >
              <Link
                href="/nao-conformidades"
                className={classesDoBotao({
                  variante: "secundario",
                  tamanho: "grande",
                })}
              >
                Limpar filtros
              </Link>
            </EstadoVazio>
          ) : (
            <EstadoVazio
              icone={CircleCheck}
              titulo="Nenhuma não-conformidade aberta"
              texto="Os problemas achados nas rondas aparecem aqui."
            />
          )
        ) : (
          <div className="grid gap-3">
            <p className="text-corpo text-texto-suave wrap-anywhere">
              {`${numeros.abertas} ${numeros.abertas === 1 ? "aberta" : "abertas"}, ${numeros.emAtendimento} em atendimento.`}
            </p>
            <ul className="border-t border-linha">
              {itens.map((n) => (
                <li
                  key={n.id}
                  className="grid grid-cols-1 gap-1 border-b border-linha py-3 wrap-anywhere"
                >
                  <Link
                    href={`/nao-conformidades/${n.id}`}
                    className="flex min-h-controle items-center text-subtitulo underline-offset-4 hover:underline"
                  >
                    {n.titulo}
                  </Link>
                  <p className="text-corpo text-texto-suave">
                    Nº {n.numero} · {n.codigo} · {DO_TIPO[n.tipo as Tipo].um}
                    {n.endereco
                      ? ` · ${[n.endereco.edificacao, ...n.endereco.caminho].join(" › ")}`
                      : ""}
                  </p>
                  <p className="text-corpo">
                    {[
                      SITUACAO_NA_TELA[n.situacao as SituacaoDaNc],
                      n.responsavel,
                      n.prazo && `até ${dataPorExtenso(n.prazo)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <EtiquetaDaGravidade gravidade={n.gravidade as Gravidade} />
                    {n.atrasada && (
                      <span className="text-corpo font-semibold text-critico">
                        Prazo vencido
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        {(pagina > 0 || temMais) && (
          <nav aria-label="Páginas" className="flex flex-wrap gap-3">
            {[
              pagina > 0 && ([pagina - 1, "Anteriores"] as const),
              temMais && ([pagina + 1, "Próximas"] as const),
            ]
              .filter((p) => p !== false)
              .map(([n, rotulo]) => (
                <Link
                  key={rotulo}
                  href={{ query: { ...pedido, pagina: String(n) } }}
                  className={classesDoBotao({
                    variante: "secundario",
                    tamanho: "grande",
                  })}
                >
                  {rotulo}
                </Link>
              ))}
          </nav>
        )}
      </div>
    </>
  );
}

export default function Pagina({
  searchParams,
}: PageProps<"/nao-conformidades">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
