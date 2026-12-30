"use client";

// A lista de não-conformidades no molde novo: abas com contagem pela
// situação, os três atalhos de sempre, busca e filtros numa barra só, tabela
// na largura toda e a não-conformidade aberta numa janela por cima.
//
// Tudo o que escolhe o que a lista mostra (aba, busca, filtros, atalhos,
// página e o item aberto) mora no endereço, e é o servidor que filtra e
// fatia. A busca vai ao endereço quando a pessoa a confirma (Enter, ou ao
// sair do campo).

import { ChevronLeft, ChevronRight, ListFilter } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { DO_TIPO, TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import {
  type EstadoDeNc,
  enderecoDeNc,
  lerEstadoDeNc,
  NC_SEM_FILTRO,
} from "@/modulos/rondas/endereco-de-nc";
import {
  GRAVIDADES,
  type Gravidade,
  type SituacaoDaNc,
} from "@/modulos/rondas/regras";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { BarraDeFiltros } from "@/ui/barra-de-filtros";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { Selecao } from "@/ui/selecao";
import { useDuasFormas } from "@/ui/use-estreito";
import { dataPorExtenso } from "../equipamentos/textos";
import type { DadosDaNc } from "./acoes-da-nc";
import { JanelaDaNc } from "./janela-da-nc";
import type { ListaNaTela } from "./para-a-tela";
import {
  EtiquetaDaGravidade,
  GRAVIDADE_NA_TELA,
  SITUACAO_NA_TELA,
} from "./textos";

type Resultado = ListaNaTela;
type Linha = Resultado["itens"][number];

// Colunas que só aparecem com espaço: a tabela nunca rola de lado. A largura
// que conta é a da própria lista (o menu lateral toma um pedaço da tela).
const DE_1024 = "hidden @5xl/ncs:table-cell";
// Equipamento e Local só entram com 1440 de conteúdo (90 rem), e não no corte
// @7xl (1232): as colunas de largura fixa somam 1200, e num computador de
// 1366 com o menu recolhido sobravam 34 para a coluna Problema, que sumia.
// Com 1440 ela fica com 238 ou mais. Abaixo disso o equipamento e o local
// seguem na segunda linha da célula do problema, que usa o mesmo corte.
const DE_1280 = "hidden @[90rem]/ncs:table-cell";

// O campo de busca da barra de filtros: como o Campo, sem o rótulo em cima
// (quem não vê lê o `aria-label`). Os seletores ao lado são a `Selecao` com
// `semRotulo`.
const CONTROLE =
  "min-h-comando min-w-0 rounded-controle border border-borda-controle bg-tela px-3 text-leitura text-tinta transition-colors duration-150 placeholder:text-discreto hover:border-apoio";

/** O que não há para mostrar: um traço à vista, a frase para quem não vê. */
function Traco({ quer }: { quer: string }) {
  return (
    <span className="text-discreto">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{quer}</span>
    </span>
  );
}

/** Quantos filtros da barra estão ligados (a aba e a busca não contam). */
const filtrosLigados = (e: EstadoDeNc) =>
  [e.gravidade, e.tipo, e.unidadeId, e.edificacaoId, e.responsavelId].filter(
    Boolean,
  ).length;

/**
 * O texto da busca como o endereço o aceita: limpo, cortado, e vazio se
 * parecer CPF. Quem decide é o leitor do endereço, o mesmo do servidor.
 */
const limparBusca = (texto: string) => lerEstadoDeNc({ busca: texto }).busca;

const ABAS = [
  ["abertas", "Abertas e em atendimento"],
  ["aberta", "Aberta"],
  ["em_atendimento", "Em atendimento"],
  ["concluida", "Concluída"],
] as const;

const localDe = (n: Linha) =>
  n.endereco ? [n.endereco.edificacao, ...n.endereco.caminho].join(" › ") : "";

const tipoDe = (n: Linha) => DO_TIPO[n.tipo as Tipo].um;

export function ListaDeNc({
  estado,
  resultado,
  porPagina,
  aberta,
  hoje,
}: {
  /** O que o servidor leu do endereço para montar esta página. */
  estado: EstadoDeNc;
  resultado: Resultado;
  porPagina: number;
  /** A não-conformidade do `item` do endereço; `null` se não há ou não existe. */
  aberta: DadosDaNc | null;
  hoje: string;
}) {
  const router = useRouter();
  const { celular, mesa, naoSabe, soNoCelular, soNaMesa } = useDuasFormas();
  const [indo, transicao] = useTransition();
  // A aba troca na hora do clique; a lista chega logo depois.
  const [aba, verAba] = useOptimistic(estado.situacao ?? "abertas");
  const [filtrando, setFiltrando] = useState(false);

  // O estado mais novo, para o que roda depois.
  const atual = useRef(estado);
  atual.current = estado;

  // A BUSCA: o campo é da tela; o endereço só recebe o texto confirmado.
  const [busca, setBusca] = useState(estado.busca);
  const [buscaLida, setBuscaLida] = useState(estado.busca);
  if (buscaLida !== estado.busca) {
    // O endereço mudou (voltar, limpar, um link): o campo o segue.
    setBuscaLida(estado.busca);
    setBusca(estado.busca);
  }

  /** Muda a lista: vai ao servidor. Qualquer mudança volta à página 1. */
  const ir = (muda: Partial<EstadoDeNc>, trocar = false) =>
    transicao(() => {
      const destino = enderecoDeNc({
        ...atual.current,
        pagina: 0,
        ...muda,
        item: null,
      });
      if (trocar) router.replace(destino, { scroll: false });
      else router.push(destino, { scroll: false });
    });
  const confirmarBusca = () => {
    const texto = limparBusca(busca);
    if (texto !== atual.current.busca) ir({ busca: texto }, true);
  };
  const limparFiltros = () => {
    setBusca("");
    // A aba não é filtro: quem limpa continua na aba em que está.
    ir({ ...NC_SEM_FILTRO, situacao: atual.current.situacao });
  };

  // A NÃO-CONFORMIDADE NA JANELA. O id fica no endereço (a janela tem link) e
  // quem a lê é a página, no servidor. O clique abre a janela na hora, com o
  // número da linha, e o resto chega com a página. Abrir empurra uma entrada
  // no histórico, e fechar VOLTA a ela; quem chegou pelo link, ou mudou algo
  // com a janela aberta, troca a entrada (a lista guardada estaria velha).
  const [naJanela, verNaJanela] = useState(estado.item);
  const [doEndereco, setDoEndereco] = useState(estado.item);
  const [, transicaoDaJanela] = useTransition();
  const origem = useRef<HTMLElement | null>(null);
  const pelaTela = useRef(false);
  /** A lista como chegou junto com a janela: se for relida, algo mudou. */
  const daAbertura = useRef<Resultado | null>(null);
  if (doEndereco !== estado.item) {
    setDoEndereco(estado.item);
    verNaJanela(estado.item);
    daAbertura.current = resultado;
  }
  const abrirItem = (n: Linha, foco: HTMLElement | null) => {
    origem.current = foco;
    pelaTela.current = true;
    verNaJanela(n.id);
    transicaoDaJanela(() => {
      router.push(enderecoDeNc({ ...atual.current, item: n.id }), {
        scroll: false,
      });
    });
  };
  const fecharJanela = () => {
    const noEndereco = new URLSearchParams(window.location.search).get("item");
    const voltar =
      pelaTela.current &&
      noEndereco !== null &&
      noEndereco === naJanela &&
      daAbertura.current === resultado;
    pelaTela.current = false;
    verNaJanela(null);
    if (voltar) return router.back();
    transicaoDaJanela(() => {
      router.replace(enderecoDeNc({ ...atual.current, item: null }), {
        scroll: false,
      });
    });
  };
  /** O link abre a janela; com Ctrl, Shift ou o botão do meio, a aba nova. */
  const aoClicarNoItem =
    (n: Linha) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
        return;
      e.preventDefault();
      abrirItem(n, e.currentTarget);
    };

  // Uma ação pode tirar a linha da lista (concluir, na aba das abertas): se a
  // janela fechar e o link de origem não existir mais, o foco vai ao título.
  const tudo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (naJanela || !origem.current || origem.current.isConnected) return;
    origem.current = null;
    const h1 = tudo.current?.parentElement?.querySelector<HTMLElement>("h1");
    h1?.setAttribute("tabindex", "-1");
    h1?.focus();
  });

  // `abas`: quantas há em cada situação, com os filtros e sem o corte da aba.
  // `veNomes`: quem vê nomes em algum prédio tem a coluna de responsável,
  // mesmo que ninguém tenha sido definido ainda.
  const { itens, numeros, opcoes, total, abas, veNomes } = resultado;
  const ligados = filtrosLigados(estado);
  const umAtalho = estado.minhas || estado.vencidas || estado.semResponsavel;
  const comFiltro = ligados > 0 || umAtalho || estado.busca !== "";
  // Os atalhos contam tudo o que está aberto, não o filtro. Ligar um limpa os
  // outros filtros; clicar no ligado limpa.
  const atalhos = [
    {
      chave: "vencidas" as const,
      ligado: estado.vencidas,
      n: numeros.vencidas,
      rotulo: "com prazo vencido",
    },
    {
      chave: "semResponsavel" as const,
      ligado: estado.semResponsavel,
      n: numeros.semResponsavel,
      rotulo: "sem responsável",
    },
    {
      chave: "minhas" as const,
      ligado: estado.minhas,
      n: numeros.comigo,
      rotulo: "comigo",
    },
  ].filter((a) => a.n > 0 || a.ligado);
  const atalho = (a: (typeof atalhos)[number], className?: string) => (
    <Link
      // A chave vai no próprio botão: é por ela que a barra reconhece a casa
      // quando o "Limpar" entra antes, e o foco fica onde estava.
      key={a.chave}
      href={a.ligado ? "/nao-conformidades" : enderecoDeNc({ [a.chave]: true })}
      scroll={false}
      aria-current={a.ligado ? "true" : undefined}
      className={classesDoBotao({
        variante: "secundario",
        className: cn(
          a.ligado && "border-tinta bg-recuado font-semibold",
          className,
        ),
      })}
    >
      {a.n} {a.rotulo}
    </Link>
  );

  const opcoesDeGravidade = (
    <>
      <option value="">Todas as gravidades</option>
      {GRAVIDADES.map((g) => (
        <option key={g} value={g}>
          {`Gravidade ${GRAVIDADE_NA_TELA[g].toLowerCase()}`}
        </option>
      ))}
    </>
  );
  const opcoesDeTipo = (
    <>
      <option value="">Todos os tipos</option>
      {TIPOS.map((t) => (
        <option key={t} value={t}>
          {DO_TIPO[t].nome}
        </option>
      ))}
    </>
  );
  const opcoesDeUnidade = (
    <>
      <option value="">Todas as unidades</option>
      {opcoes.unidades.map((u) => (
        <option key={u.id} value={u.id}>
          {u.nome}
        </option>
      ))}
    </>
  );
  const opcoesDeEdificacao = (
    <>
      <option value="">Todas as edificações</option>
      {opcoes.edificacoes.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nome}
        </option>
      ))}
    </>
  );
  const opcoesDeResponsavel = (
    <>
      <option value="">Qualquer responsável</option>
      {opcoes.responsaveis.map((r) => (
        <option key={r.id} value={r.id}>
          {r.nome}
        </option>
      ))}
    </>
  );
  const mudarGravidade = (v: string) =>
    ir({ gravidade: GRAVIDADES.find((g) => g === v) ?? null });
  const mudarTipo = (v: string) =>
    ir({ tipo: TIPOS.find((t) => t === v) ?? null });
  const mudarUnidade = (v: string) => ir({ unidadeId: v || null });
  const mudarEdificacao = (v: string) => ir({ edificacaoId: v || null });
  const mudarResponsavel = (v: string) => ir({ responsavelId: v || null });
  const temUnidades = opcoes.unidades.length > 1;
  const temEdificacoes = opcoes.edificacoes.length > 1;
  const temResponsaveis = opcoes.responsaveis.length > 0;

  const vazio = comFiltro ? (
    <>
      Nenhuma não-conformidade com estes filtros.{" "}
      <button
        type="button"
        onClick={limparFiltros}
        className="rounded-md font-medium text-elo underline"
      >
        Limpar filtros
      </button>
    </>
  ) : estado.situacao ? (
    "Nenhuma não-conformidade nesta aba."
  ) : (
    "Nenhuma não-conformidade aberta. Os problemas achados nas rondas aparecem aqui."
  );

  const prazoDe = (n: Linha) =>
    n.prazo ? `até ${dataPorExtenso(n.prazo)}` : "";
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const primeira = estado.pagina * porPagina + 1;
  const quantasColunas = 7 + Number(veNomes);

  return (
    <>
      <CabecalhoDaPagina titulo="Não-conformidades" />

      <div
        ref={tudo}
        data-ncs
        className="@container/ncs mt-4 grid grid-cols-1 gap-4"
      >
        <Abas
          valor={aba}
          aoMudar={(a) => {
            const escolhida = ABAS.find(([valor]) => valor === a)?.[0];
            const situacao =
              !escolhida || escolhida === "abertas" ? null : escolhida;
            transicao(() => {
              verAba(situacao ?? "abertas");
              router.push(
                enderecoDeNc({
                  ...atual.current,
                  situacao,
                  pagina: 0,
                  item: null,
                }),
                { scroll: false },
              );
            });
          }}
        >
          <ListaDeAbas rotulo="Situação">
            {ABAS.map(([valor, nome]) => (
              <Aba
                key={valor}
                valor={valor}
                conta={
                  valor === "abertas"
                    ? abas.aberta + abas.em_atendimento
                    : abas[valor]
                }
              >
                {nome}
              </Aba>
            ))}
          </ListaDeAbas>
        </Abas>

        {/* A barra de filtros de toda lista: a busca fica com as casas que
            sobram, cada filtro com uma casa igual, e a linha fecha na borda.
            No computador os atalhos entram como casas da mesma barra. */}
        <BarraDeFiltros
          soBuscaNoCelular={naoSabe}
          data-filtros
          busca={
            <div className="flex gap-2">
              <input
                type="search"
                name="busca"
                aria-label="Buscar por número, código ou problema"
                placeholder="Buscar número, código ou problema"
                autoComplete="off"
                enterKeyHint="search"
                value={busca}
                onBlur={confirmarBusca}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    confirmarBusca();
                  }
                }}
                onChange={(e) => {
                  setBusca(e.target.value);
                  // Campo esvaziado: a lista não fica filtrada pelo que sumiu.
                  if (e.target.value === "" && atual.current.busca !== "")
                    ir({ busca: "" }, true);
                }}
                className={cn(CONTROLE, "w-0 flex-1")}
              />
              {celular && (
                // No celular os filtros vão para uma folha, atrás deste botão.
                <Botao
                  variante="secundario"
                  className={cn("shrink-0", soNoCelular)}
                  onClick={() => setFiltrando(true)}
                >
                  <ListFilter aria-hidden="true" />
                  Filtrar{ligados > 0 ? ` (${ligados})` : ""}
                </Botao>
              )}
            </div>
          }
        >
          {mesa && (
            <>
              <Selecao
                semRotulo
                rotulo="Gravidade"
                value={estado.gravidade ?? ""}
                onChange={(e) => mudarGravidade(e.target.value)}
              >
                {opcoesDeGravidade}
              </Selecao>
              <Selecao
                semRotulo
                rotulo="Tipo"
                value={estado.tipo ?? ""}
                onChange={(e) => mudarTipo(e.target.value)}
              >
                {opcoesDeTipo}
              </Selecao>
              {temUnidades && (
                <Selecao
                  semRotulo
                  rotulo="Unidade"
                  value={estado.unidadeId ?? ""}
                  onChange={(e) => mudarUnidade(e.target.value)}
                >
                  {opcoesDeUnidade}
                </Selecao>
              )}
              {temEdificacoes && (
                <Selecao
                  semRotulo
                  rotulo="Edificação"
                  value={estado.edificacaoId ?? ""}
                  onChange={(e) => mudarEdificacao(e.target.value)}
                >
                  {opcoesDeEdificacao}
                </Selecao>
              )}
              {temResponsaveis && (
                <Selecao
                  semRotulo
                  rotulo="Responsável"
                  value={estado.responsavelId ?? ""}
                  onChange={(e) => mudarResponsavel(e.target.value)}
                >
                  {opcoesDeResponsavel}
                </Selecao>
              )}
              {comFiltro && (
                <Botao
                  variante="secundario"
                  className="w-full"
                  onClick={limparFiltros}
                >
                  Limpar
                </Botao>
              )}
              {atalhos.map((a) => atalho(a, "w-full"))}
            </>
          )}
        </BarraDeFiltros>

        {/* No celular os atalhos são uma fila de botões sob a busca. */}
        {celular && atalhos.length > 0 && (
          <ul data-atalhos className={cn("flex flex-wrap gap-2", soNoCelular)}>
            {atalhos.map((a) => (
              // Cada atalho cresce até fechar a linha: dois lado a lado
              // quando cabem, senão um por linha na largura toda.
              <li key={a.chave} className="flex-auto">
                {atalho(a, "w-full")}
              </li>
            ))}
          </ul>
        )}

        <output className="sr-only">
          {indo
            ? "Procurando…"
            : total === 1
              ? "1 não-conformidade"
              : `${total} não-conformidades`}
        </output>

        <div
          data-moldura-da-lista
          aria-busy={indo || undefined}
          className={cn(
            "overflow-hidden rounded-cartao border border-borda bg-tela transition-opacity",
            indo && "opacity-60",
          )}
        >
          {celular &&
            (itens.length === 0 ? (
              <p
                className={cn(
                  "flex min-h-24 items-center justify-center px-4 py-3 text-center text-apoio",
                  soNoCelular,
                )}
              >
                <span>{vazio}</span>
              </p>
            ) : (
              // Linha 1: o problema e a gravidade. Linha 2: número, código,
              // situação e prazo. Linha 3: o local. O resto está na janela.
              <ul aria-label="Não-conformidades" className={soNoCelular}>
                {itens.map((n) => (
                  <li
                    key={n.id}
                    data-linha={n.id}
                    className="border-b border-borda last:border-b-0"
                  >
                    <Link
                      href={enderecoDeNc({ ...estado, item: n.id })}
                      // Sem busca antecipada: cada linha leria uma ficha.
                      prefetch={false}
                      scroll={false}
                      onClick={aoClicarNoItem(n)}
                      data-problema
                      className="grid min-h-16 grid-cols-1 content-center gap-y-1 px-4 py-2 hover:bg-recuado"
                    >
                      <span className="line-clamp-2 font-medium wrap-anywhere">
                        {n.titulo}
                      </span>
                      {/* A etiqueta fica na última linha, sozinha (`order-last`): ao
                          lado do nome, com a letra de 16, ela tomava a largura e
                          o nome ficava cortado no celular. */}
                      <span className="order-last justify-self-start">
                        <EtiquetaDaGravidade
                          gravidade={n.gravidade as Gravidade}
                        />
                      </span>
                      <span className="text-base text-apoio wrap-anywhere">
                        Nº {n.numero} · {n.codigo} ·{" "}
                        {SITUACAO_NA_TELA[n.situacao as SituacaoDaNc]}
                        {n.prazo && (
                          <>
                            {" · "}
                            <span
                              className={cn(
                                n.atrasada && "font-semibold text-vencido",
                              )}
                            >
                              {n.atrasada ? "Prazo vencido, " : ""}
                              {prazoDe(n)}
                            </span>
                          </>
                        )}
                      </span>
                      {/* O local, como na tela de antes. O tipo e o
                          responsável ficam na janela. */}
                      {localDe(n) && (
                        <span className="text-base text-apoio wrap-anywhere">
                          {localDe(n)}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            ))}
          {mesa && (
            <table className={cn(TABELA, soNaMesa)}>
              <caption className="sr-only">Não-conformidades</caption>
              <thead>
                <tr>
                  <th scope="col" className={cn(TH, "w-16")}>
                    Nº
                  </th>
                  <th scope="col" className={TH}>
                    Problema
                  </th>
                  <th scope="col" className={cn(TH, DE_1280, "w-48")}>
                    Equipamento
                  </th>
                  <th scope="col" className={cn(TH, DE_1280, "w-64")}>
                    Local
                  </th>
                  {/* 208: "Gravidade média" na letra de 16 cabe numa linha. */}
                  <th scope="col" className={cn(TH, "w-52")}>
                    Gravidade
                  </th>
                  <th scope="col" className={cn(TH, "w-40")}>
                    Situação
                  </th>
                  {veNomes && (
                    <th scope="col" className={cn(TH, DE_1024, "w-40")}>
                      Responsável
                    </th>
                  )}
                  <th scope="col" className={cn(TH, "w-40")}>
                    Prazo
                  </th>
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
                  itens.map((n) => {
                    const local = localDe(n);
                    return (
                      <tr
                        key={n.id}
                        data-linha={n.id}
                        className={cn(TR, "cursor-pointer")}
                        // A linha inteira abre a não-conformidade.
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest("button, a"))
                            return;
                          abrirItem(
                            n,
                            e.currentTarget.querySelector<HTMLElement>(
                              "[data-problema]",
                            ),
                          );
                        }}
                      >
                        <td className={cn(TD, "tabular-nums")}>{n.numero}</td>
                        <td className={cn(TD, "truncate")} title={n.titulo}>
                          <Link
                            href={enderecoDeNc({ ...estado, item: n.id })}
                            // Sem busca antecipada: cada linha leria uma ficha.
                            prefetch={false}
                            scroll={false}
                            onClick={aoClicarNoItem(n)}
                            data-problema
                            // O alvo leva a altura da linha, não só a da letra.
                            className="-my-2 inline-flex min-h-comando max-w-full items-center rounded-md font-medium"
                          >
                            <span className="truncate">{n.titulo}</span>
                          </Link>
                          {/* Sem as colunas, o equipamento e o local descem
                              para cá, inteiros: a linha quebra em vez de
                              cortar. */}
                          <span className="block pb-1.5 text-base whitespace-normal text-apoio wrap-anywhere @[90rem]/ncs:hidden">
                            {n.codigo} · {tipoDe(n)}
                            {local && " · "}
                            {local}
                            {veNomes && n.responsavel && (
                              <span className="@5xl/ncs:hidden">
                                {" · "}
                                {n.responsavel}
                              </span>
                            )}
                          </span>
                        </td>
                        <td
                          className={cn(TD, DE_1280, "truncate")}
                          title={`${n.codigo} · ${tipoDe(n)}`}
                        >
                          {n.codigo}
                          <span className="text-apoio"> · {tipoDe(n)}</span>
                        </td>
                        <td
                          className={cn(TD, DE_1280, "truncate")}
                          title={local}
                        >
                          {local || <Traco quer="sem local" />}
                        </td>
                        <td className={TD}>
                          <EtiquetaDaGravidade
                            gravidade={n.gravidade as Gravidade}
                          />
                        </td>
                        <td className={cn(TD, "truncate")}>
                          {SITUACAO_NA_TELA[n.situacao as SituacaoDaNc]}
                        </td>
                        {veNomes && (
                          <td
                            className={cn(TD, DE_1024, "truncate")}
                            title={n.responsavel}
                          >
                            {n.responsavel ??
                              (n.temResponsavel ? (
                                "Definido"
                              ) : (
                                <Traco quer="sem responsável" />
                              ))}
                          </td>
                        )}
                        <td className={cn(TD, "truncate")}>
                          {n.prazo ? (
                            <>
                              {prazoDe(n)}
                              {n.atrasada && (
                                <span className="block text-base font-semibold text-vencido">
                                  Prazo vencido
                                </span>
                              )}
                            </>
                          ) : (
                            <Traco quer="sem prazo" />
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          <div
            data-rodape-da-lista
            className="flex items-center justify-between gap-4 border-t border-borda px-4 py-2 text-leitura"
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
                disabled={!resultado.temMais || indo}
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
            rotulo="Gravidade"
            value={estado.gravidade ?? ""}
            onChange={(e) => mudarGravidade(e.target.value)}
          >
            {opcoesDeGravidade}
          </Selecao>
          <Selecao
            rotulo="Tipo"
            value={estado.tipo ?? ""}
            onChange={(e) => mudarTipo(e.target.value)}
          >
            {opcoesDeTipo}
          </Selecao>
          {temUnidades && (
            <Selecao
              rotulo="Unidade"
              value={estado.unidadeId ?? ""}
              onChange={(e) => mudarUnidade(e.target.value)}
            >
              {opcoesDeUnidade}
            </Selecao>
          )}
          {temEdificacoes && (
            <Selecao
              rotulo="Edificação"
              value={estado.edificacaoId ?? ""}
              onChange={(e) => mudarEdificacao(e.target.value)}
            >
              {opcoesDeEdificacao}
            </Selecao>
          )}
          {temResponsaveis && (
            <Selecao
              rotulo="Responsável"
              value={estado.responsavelId ?? ""}
              onChange={(e) => mudarResponsavel(e.target.value)}
            >
              {opcoesDeResponsavel}
            </Selecao>
          )}
        </div>
      </Dialogo>

      {naJanela && (
        <JanelaDaNc
          // Outra não-conformidade, outra janela: nada da anterior fica.
          key={naJanela}
          ficha={aberta?.id === naJanela ? aberta : null}
          // Só depois de o servidor responder por ESTE id.
          sumiu={estado.item === naJanela && !aberta}
          numero={itens.find((n) => n.id === naJanela)?.numero}
          aoFechar={fecharJanela}
          devolverFocoA={origem.current}
          hoje={hoje}
        />
      )}
    </>
  );
}
