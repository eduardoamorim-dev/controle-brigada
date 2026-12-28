"use client";

// A lista de atas no molde novo: dois filtros numa barra, tabela na largura
// toda (lista de duas linhas no celular) e o rodapé de páginas. Sem abas: a
// consulta não conta por situação, então a situação é filtro, como sempre foi.
//
// Os filtros e a página moram no endereço, e é o servidor que filtra e fatia.
// A ata abre em página própria: é documento longo, com assinatura.

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSignature,
  ListFilter,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, useRef, useState, useTransition } from "react";
import type { listarAtas } from "@/modulos/atas/consulta";
import {
  ATAS_SEM_FILTRO,
  type EstadoDeAtas,
  enderecoDaAta,
  enderecoDeAtas,
  SITUACOES_NO_ENDERECO,
} from "@/modulos/atas/endereco";
import { BarraDeFiltros } from "@/ui/barra-de-filtros";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { Selecao } from "@/ui/selecao";
import { useEstreito } from "@/ui/use-estreito";
import { dataPorExtenso } from "../equipamentos/textos";
import { EtiquetaDaAta, nomeDaAta, quantas, SITUACAO_NA_TELA } from "./textos";

type Resultado = Awaited<ReturnType<typeof listarAtas>>;
type Linha = Resultado["itens"][number];

// Colunas que só aparecem com espaço (lista de 1280 para cima): a tabela nunca
// rola de lado, e o nome da ata fica com a largura que precisa. A largura que
// conta é a da própria lista (o menu lateral toma um pedaço da tela). Sem as
// colunas, o que elas mostram desce para a segunda linha do nome.
const DE_1280 = "hidden @7xl/atas:table-cell";

// A célula do nome da ata quebra a linha: o título é uma frase, e a lista de
// antes o mostrava inteiro. Não parte do `TD` do molde, que fixa a altura e
// proíbe a quebra (duas classes que se contradizem não se resolvem pela
// ordem em que são escritas).
const CELULA_DO_NOME =
  "border-b border-borda px-4 py-1 align-middle wrap-anywhere group-last:border-b-0";

// O controle da barra de filtros: como a Selecao, sem o rótulo em cima (quem
// não vê lê o `aria-label`).
const CONTROLE =
  "min-h-comando min-w-0 rounded-controle border border-borda-controle bg-tela px-3 text-leitura text-tinta transition-colors duration-150 hover:border-apoio";

function Filtro({
  rotulo,
  children,
  ...resto
}: ComponentProps<"select"> & { rotulo: string }) {
  return (
    <span className="relative flex min-w-0">
      <select
        aria-label={rotulo}
        className={cn(
          CONTROLE,
          "w-full appearance-none truncate pr-9 hover:bg-recuado",
        )}
        {...resto}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-apoio"
      />
    </span>
  );
}

/** O que não há para mostrar: um traço à vista, a frase para quem não vê. */
function Traco({ quer }: { quer: string }) {
  return (
    <span className="text-discreto">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{quer}</span>
    </span>
  );
}

/** "Assinaram N de M": só para quem cuida daquela ata, e fora de rascunho. */
const assinaturasDe = (a: Linha) =>
  a.participantes === null || a.situacao === "rascunho"
    ? null
    : `Assinaram ${a.assinaturas ?? 0} de ${a.participantes}`;

/** O que a ata é para quem olha. */
const paraMim = (a: Linha) =>
  a.faltaMinhaAssinatura
    ? "Falta a sua assinatura"
    : // Na cancelada não se sabe daqui qual versão a pessoa assinou: a lista
      // só diz que ela participa.
      a.participo && a.situacao === "publicada"
      ? "Você assinou"
      : a.participo && a.situacao === "cancelada"
        ? "Você participa"
        : null;

export function ListaDeAtas({
  estado,
  resultado,
  porPagina,
}: {
  /** O que o servidor leu do endereço para montar esta página. */
  estado: EstadoDeAtas;
  resultado: Resultado;
  porPagina: number;
}) {
  const router = useRouter();
  const estreito = useEstreito();
  const [indo, transicao] = useTransition();
  const [filtrando, setFiltrando] = useState(false);
  // O estado mais novo, para o que roda depois.
  const atual = useRef(estado);
  atual.current = estado;

  /** Muda a lista: vai ao servidor. Mudar filtro volta à página 1. */
  const ir = (muda: Partial<EstadoDeAtas>) =>
    transicao(() => {
      router.push(enderecoDeAtas({ ...atual.current, pagina: 0, ...muda }), {
        scroll: false,
      });
    });
  const limparFiltros = () => ir(ATAS_SEM_FILTRO);

  // `vejoOutras`: há atas de outras pessoas para ver, e o filtro "Mostrar"
  // faz sentido. Quem só participa não o recebe.
  const { itens, total, temMais, podeCriar, vejoOutras } = resultado;
  // Rascunho só aparece para quem cuida: aos outros o filtro não o oferece.
  const situacoes = SITUACOES_NO_ENDERECO.filter(
    (s) => podeCriar || s !== "rascunho",
  );
  const ligados = Number(estado.situacao !== null) + Number(estado.meus);
  const mudarSituacao = (v: string) =>
    ir({ situacao: situacoes.find((s) => s === v) ?? null });
  const mudarMostrar = (v: string) => ir({ meus: v === "1" });
  const opcoesDeSituacao = (
    <>
      <option value="">Todas as situações</option>
      {situacoes.map((s) => (
        <option key={s} value={s}>
          {SITUACAO_NA_TELA[s]}
        </option>
      ))}
    </>
  );
  const opcoesDeMostrar = (
    <>
      <option value="">Todas que posso ver</option>
      <option value="1">Só as minhas</option>
    </>
  );

  // A coluna existe quando alguma linha da página tem o que mostrar nela.
  const comAssinaturas = itens.some((a) => assinaturasDe(a) !== null);
  const comVoce = itens.some((a) => paraMim(a) !== null);
  const comAcao = itens.some((a) => a.faltaMinhaAssinatura);
  const quantasColunas =
    4 + Number(comAssinaturas) + Number(comVoce) + Number(comAcao);

  const vazio =
    ligados > 0 ? (
      <>
        Nenhuma ata com estes filtros.{" "}
        <button
          type="button"
          onClick={limparFiltros}
          className="rounded-md font-medium text-elo underline"
        >
          Limpar filtros
        </button>
      </>
    ) : podeCriar ? (
      "Nenhuma ata ainda. Crie a primeira em Nova ata."
    ) : (
      "Nenhuma ata ainda. As atas das reuniões de que você participar aparecem aqui."
    );

  /** Assina-se depois de ler: o botão leva ao texto. */
  const lerEAssinar = (a: Linha, className?: string) => (
    <Link
      href={enderecoDaAta(a.id)}
      // Para quem cuida, o principal da tela é "Nova ata": aqui fica neutro.
      className={classesDoBotao({
        variante: podeCriar ? "secundario" : "primario",
        tamanho: "pequeno",
        className: cn("whitespace-nowrap", className),
      })}
      aria-label={`Ler e assinar: ${nomeDaAta(a.numero, a.titulo)}`}
    >
      <FileSignature aria-hidden="true" />
      Ler e assinar
    </Link>
  );

  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const primeira = estado.pagina * porPagina + 1;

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
      <div data-atas className="@container/atas mt-4 grid grid-cols-1 gap-4">
        {/* A barra de filtros de toda lista: sem busca, os filtros repartem
            a largura em casas iguais. */}
        <BarraDeFiltros data-filtros>
          {estreito ? (
            // No celular os filtros vão para uma folha, atrás deste botão.
            <Botao variante="secundario" onClick={() => setFiltrando(true)}>
              <ListFilter aria-hidden="true" />
              Filtrar{ligados > 0 ? ` (${ligados})` : ""}
            </Botao>
          ) : (
            <>
              <Filtro
                rotulo="Situação"
                value={estado.situacao ?? ""}
                onChange={(e) => mudarSituacao(e.target.value)}
              >
                {opcoesDeSituacao}
              </Filtro>
              {vejoOutras && (
                <Filtro
                  rotulo="Mostrar"
                  value={estado.meus ? "1" : ""}
                  onChange={(e) => mudarMostrar(e.target.value)}
                >
                  {opcoesDeMostrar}
                </Filtro>
              )}
              {ligados > 0 && (
                <Botao
                  variante="secundario"
                  className="w-full"
                  onClick={limparFiltros}
                >
                  Limpar
                </Botao>
              )}
            </>
          )}
        </BarraDeFiltros>
        <output className="sr-only">
          {indo ? "Procurando…" : quantas(total, "ata")}
        </output>
        <div
          data-moldura-da-lista
          aria-busy={indo || undefined}
          className={cn(
            "overflow-hidden rounded-cartao border border-borda bg-tela transition-opacity",
            indo && "opacity-60",
          )}
        >
          {estreito ? (
            itens.length === 0 ? (
              <p className="flex min-h-24 items-center justify-center px-4 py-3 text-center text-apoio">
                <span>{vazio}</span>
              </p>
            ) : (
              // Linha 1: a ata e a etiqueta. Linha 2: data, onde e o que ela é
              // para quem olha. "Ler e assinar" embaixo, na largura. As que
              // esperam a assinatura da pessoa já vêm primeiro do servidor.
              <ul aria-label={quantas(total, "ata")}>
                {itens.map((a) => (
                  <li
                    key={a.id}
                    data-linha={a.id}
                    className="grid grid-cols-1 gap-2 border-b border-borda px-4 py-2 last:border-b-0"
                  >
                    <Link
                      href={enderecoDaAta(a.id)}
                      // Sem busca antecipada: cada linha leria uma ata.
                      prefetch={false}
                      data-ata
                      className="-mx-4 grid min-h-14 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-1 px-4 hover:bg-recuado"
                    >
                      <span className="font-medium wrap-anywhere">
                        {nomeDaAta(a.numero, a.titulo)}
                      </span>
                      <EtiquetaDaAta situacao={a.situacao} />
                      <span className="col-span-2 text-base text-apoio wrap-anywhere">
                        {[
                          dataPorExtenso(a.data),
                          a.lugar ?? "Empresa inteira",
                          assinaturasDe(a),
                          paraMim(a),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </Link>
                    {a.faltaMinhaAssinatura && lerEAssinar(a, "w-full")}
                  </li>
                ))}
              </ul>
            )
          ) : (
            <table className={TABELA}>
              <caption className="sr-only">{quantas(total, "ata")}</caption>
              <thead>
                <tr>
                  <th scope="col" className={TH}>
                    Ata
                  </th>
                  <th scope="col" className={cn(TH, "w-32")}>
                    Data
                  </th>
                  <th scope="col" className={cn(TH, DE_1280, "w-48")}>
                    Onde
                  </th>
                  {comAssinaturas && (
                    <th scope="col" className={cn(TH, DE_1280, "w-44")}>
                      Assinaturas
                    </th>
                  )}
                  {comVoce && (
                    <th scope="col" className={cn(TH, DE_1280, "w-56")}>
                      Você
                    </th>
                  )}
                  <th scope="col" className={cn(TH, "w-36")}>
                    Situação
                  </th>
                  {comAcao && (
                    <th scope="col" className={cn(TH, "w-44")}>
                      <span className="sr-only">Ação</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {itens.length === 0 ? (
                  <tr>
                    <td
                      colSpan={quantasColunas}
                      className="h-24 px-4 text-center text-apoio"
                    >
                      {vazio}
                    </td>
                  </tr>
                ) : (
                  itens.map((a) => {
                    const nome = nomeDaAta(a.numero, a.titulo);
                    const lugar = a.lugar ?? "Empresa inteira";
                    const assinaturas = assinaturasDe(a);
                    const voce = paraMim(a);
                    return (
                      <tr
                        key={a.id}
                        data-linha={a.id}
                        className={cn(TR, "cursor-pointer")}
                        // A linha inteira abre a ata.
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest("button, a"))
                            return;
                          router.push(enderecoDaAta(a.id));
                        }}
                      >
                        <td className={CELULA_DO_NOME}>
                          <Link
                            href={enderecoDaAta(a.id)}
                            // Sem busca antecipada: cada linha leria uma ata.
                            prefetch={false}
                            data-ata
                            // O alvo leva a altura da linha, não só a da letra.
                            className="flex min-h-pequeno items-center rounded-md font-medium"
                          >
                            {nome}
                          </Link>
                          {/* Sem as colunas, o lugar, as assinaturas e o
                              "Você…" descem para cá, inteiros: a linha quebra
                              em vez de cortar. */}
                          <span className="block pb-1 text-base text-apoio @7xl/atas:hidden">
                            {[lugar, assinaturas, voce]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </td>
                        <td className={cn(TD, "truncate")}>
                          {dataPorExtenso(a.data)}
                        </td>
                        <td
                          className={cn(TD, DE_1280, "truncate")}
                          title={lugar}
                        >
                          {lugar}
                        </td>
                        {comAssinaturas && (
                          <td className={cn(TD, DE_1280, "truncate")}>
                            {assinaturas ?? <Traco quer="sem contagem" />}
                          </td>
                        )}
                        {comVoce && (
                          <td
                            className={cn(
                              TD,
                              DE_1280,
                              "truncate",
                              a.faltaMinhaAssinatura && "font-medium",
                            )}
                          >
                            {voce ?? <Traco quer="você não participa" />}
                          </td>
                        )}
                        <td className={TD}>
                          <EtiquetaDaAta situacao={a.situacao} />
                        </td>
                        {comAcao && (
                          <td className={TD}>
                            {/* Em caixa flexível: como texto de linha, o
                                botão deixaria a linha mais alta que as
                                outras. */}
                            <div className="flex justify-end">
                              {a.faltaMinhaAssinatura && lerEAssinar(a)}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
          <div
            data-rodape-da-lista
            className="flex items-center justify-between gap-4 border-t border-borda px-4 py-2 text-sm"
          >
            <span className="text-apoio tabular-nums">
              {total === 0
                ? "0 de 0"
                : `${primeira}–${primeira + itens.length - 1} de ${total}`}
            </span>
            <div className="flex items-center gap-2">
              <BotaoIcone
                aria-label="Página anterior"
                className="size-pequeno"
                disabled={estado.pagina === 0 || indo}
                onClick={() => ir({ pagina: estado.pagina - 1 })}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </BotaoIcone>
              {/* Largura fixa: os botões não andam quando o número muda. */}
              <span className="w-28 text-center tabular-nums">
                Página {Math.min(estado.pagina + 1, paginas)} de {paginas}
              </span>
              <BotaoIcone
                aria-label="Próxima página"
                className="size-pequeno"
                disabled={!temMais || indo}
                onClick={() => ir({ pagina: estado.pagina + 1 })}
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </BotaoIcone>
            </div>
          </div>
        </div>
      </div>
      {/* Os mesmos filtros da barra, numa folha de baixo, para o celular. */}
      <Dialogo
        aberto={filtrando}
        aoFechar={() => setFiltrando(false)}
        largura="formulario"
        titulo="Filtros"
        rodape={
          <>
            <Botao variante="secundario" onClick={limparFiltros}>
              Limpar filtros
            </Botao>
            <Botao onClick={() => setFiltrando(false)}>
              {total === 1 ? "Ver 1 resultado" : `Ver ${total} resultados`}
            </Botao>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4">
          <Selecao
            rotulo="Situação"
            value={estado.situacao ?? ""}
            onChange={(e) => mudarSituacao(e.target.value)}
          >
            {opcoesDeSituacao}
          </Selecao>
          {vejoOutras && (
            <Selecao
              rotulo="Mostrar"
              value={estado.meus ? "1" : ""}
              onChange={(e) => mudarMostrar(e.target.value)}
            >
              {opcoesDeMostrar}
            </Selecao>
          )}
        </div>
      </Dialogo>
    </>
  );
}
