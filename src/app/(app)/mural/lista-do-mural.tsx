"use client";

// O Mural no molde novo: duas abas de página (No mural; Avisos que cuido, só
// para quem publica), a lista na largura toda e o aviso numa janela por cima.
//
// A aba, a página, o aviso aberto, o passo de editar e a janela Novo aviso
// moram no endereço. A página lê só a lista; o aviso quem lê é a janela.

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { type EstadoDoMural, enderecoDoMural } from "@/modulos/mural/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { cn } from "@/ui/cn";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useEstreito } from "@/ui/use-estreito";
import { useLargura } from "@/ui/use-largura";
import { FormularioDeAviso, type Opcoes } from "./formulario";
import { JanelaDoAviso } from "./janela-do-aviso";
import type { CuidoNaTela, MuralNaTela } from "./para-a-tela";
import {
  EtiquetaDaSituacao,
  EtiquetaImportante,
  EtiquetaNaoLido,
  leram,
  periodo,
} from "./textos";

type Lista = MuralNaTela | CuidoNaTela;

const ABAS = [
  ["mural", "No mural"],
  ["cuido", "Avisos que cuido"],
] as const;

/** A célula da tabela não quebra linha (`TD`): quem quebra é o conteúdo. */
const QUEBRA = "block whitespace-normal wrap-anywhere";

const lugarDe = (a: { lugar: string | null }) => a.lugar ?? "Empresa inteira";

const leituras = (a: CuidoNaTela["itens"][number]) =>
  `${leram(a.leituras)}${
    a.leiturasAntesDaEdicao > 0
      ? ` · ${leram(a.leiturasAntesDaEdicao)} só antes da edição`
      : ""
  }`;

function FormularioEsperando() {
  return (
    <div aria-busy="true" className="grid animate-pulse grid-cols-1 gap-3">
      <span className="sr-only">Carregando o formulário</span>
      <div className="h-10 rounded-controle bg-recuado" />
      <div className="h-32 rounded-controle bg-recuado" />
      <div className="h-10 rounded-controle bg-recuado" />
    </div>
  );
}

export function ListaDoMural({
  estado,
  lista,
  podePublicar,
  opcoes,
  porPagina,
  hoje,
}: {
  /** O que o servidor leu do endereço para montar esta página. */
  estado: EstadoDoMural;
  lista: Lista;
  /** Tem `brigada.mural`: vê a segunda aba e o "Novo aviso". */
  podePublicar: boolean;
  /** Onde a pessoa publica; só vem com a janela Novo aviso no endereço. */
  opcoes: Opcoes | null;
  porPagina: number;
  hoje: string;
}) {
  const router = useRouter();
  const estreito = useEstreito();
  // A lista decide pelo espaço DELA: com o menu aberto, a tela de 1024 deixa
  // 703 px, e as colunas fixas da tabela não deixavam nada para o título.
  // Abaixo do corte de cada aba valem as linhas do celular.
  const [largura, medir] = useLargura();
  const emLinhas =
    estreito ||
    (largura !== null && largura < (lista.aba === "mural" ? 50 : 63));
  const [indo, transicao] = useTransition();
  // A aba troca na hora do clique; a lista chega logo depois.
  const [aba, verAba] = useOptimistic(estado.aba ?? "mural");

  const tudo = useRef<HTMLDivElement>(null);

  // O estado mais novo, para o que roda depois.
  const atual = useRef(estado);
  atual.current = estado;

  // Trocar de página desliga o botão clicado (na última, o "Próxima"), e o
  // foco cairia no corpo da página: vai para o primeiro aviso da página nova.
  const paginaTrocada = useRef(false);
  const paginaVista = useRef(estado.pagina);
  useEffect(() => {
    if (paginaVista.current === estado.pagina) return;
    paginaVista.current = estado.pagina;
    if (!paginaTrocada.current) return;
    paginaTrocada.current = false;
    const primeiro =
      tudo.current?.querySelector<HTMLElement>("[data-aviso-link]");
    primeiro?.focus({ preventScroll: true });
    primeiro?.scrollIntoView({ block: "center" });
  }, [estado.pagina]);

  /** Muda a lista: vai ao servidor, sem janela nenhuma aberta. */
  const ir = (muda: Partial<EstadoDoMural>) => {
    paginaTrocada.current = true;
    transicao(() => {
      router.push(
        enderecoDoMural({
          ...atual.current,
          ...muda,
          aviso: null,
          passo: null,
          novo: false,
        }),
        { scroll: false },
      );
    });
  };

  // O AVISO NA JANELA. O id fica no endereço (a janela tem link). O clique
  // abre a janela na hora, e ela mesma pede o aviso. Abrir empurra uma
  // entrada no histórico, e fechar VOLTA a ela; quem chegou pelo link, ou
  // mudou algo com a janela aberta (ler um aviso muda a lista), troca a
  // entrada: a lista guardada estaria velha.
  const [naJanela, verNaJanela] = useState(estado.aviso);
  const [doEndereco, setDoEndereco] = useState(estado.aviso);
  const [, transicaoDaJanela] = useTransition();
  const origem = useRef<HTMLElement | null>(null);
  const pelaTela = useRef(false);
  /** A lista como chegou junto com a janela: se for relida, algo mudou. */
  const daAbertura = useRef<Lista | null>(null);
  if (doEndereco !== estado.aviso) {
    setDoEndereco(estado.aviso);
    verNaJanela(estado.aviso);
    daAbertura.current = lista;
  }
  const abrirAviso = (id: string, foco: HTMLElement | null) => {
    origem.current = foco;
    pelaTela.current = true;
    verNaJanela(id);
    transicaoDaJanela(() => {
      router.push(
        enderecoDoMural({ ...atual.current, aviso: id, novo: false }),
        { scroll: false },
      );
    });
  };
  const fecharAviso = () => {
    const noEndereco = new URLSearchParams(window.location.search).get("aviso");
    const voltar =
      pelaTela.current &&
      noEndereco !== null &&
      noEndereco === naJanela &&
      daAbertura.current === lista;
    pelaTela.current = false;
    fechou.current = true;
    verNaJanela(null);
    if (voltar) return router.back();
    transicaoDaJanela(() => {
      router.replace(
        enderecoDoMural({ ...atual.current, aviso: null, passo: null }),
        { scroll: false },
      );
    });
  };
  /** O passo Editar troca a entrada do histórico: não empilha. */
  const editar = (sim: boolean) =>
    transicaoDaJanela(() => {
      router.replace(
        enderecoDoMural({
          ...atual.current,
          aviso: naJanela,
          passo: sim ? "editar" : null,
        }),
        { scroll: false },
      );
    });
  /** Arquivado: a janela fecha e a lista é a de quem cuida, do começo. */
  const depoisDeArquivar = () => {
    pelaTela.current = false;
    fechou.current = true;
    verNaJanela(null);
    transicaoDaJanela(() => {
      router.replace(enderecoDoMural({ aba: "cuido" }), { scroll: false });
    });
  };
  /** O link abre a janela; com Ctrl, Shift ou o botão do meio, a aba nova. */
  const aoClicarNoAviso =
    (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
        return;
      e.preventDefault();
      abrirAviso(id, e.currentTarget);
    };

  // A JANELA NOVO AVISO. Abre na hora do clique; os lugares em que a pessoa
  // publica chegam com a página (o `novo=1` do endereço).
  const [novo, verNovo] = useState(estado.novo);
  const idDoNovo = useId();
  const [publicando, setPublicando] = useState(false);
  const [novoDoEndereco, setNovoDoEndereco] = useState(estado.novo);
  const origemDoNovo = useRef<HTMLElement | null>(null);
  if (novoDoEndereco !== estado.novo) {
    setNovoDoEndereco(estado.novo);
    verNovo(estado.novo);
  }
  const abrirNovo = (foco: HTMLElement | null) => {
    origemDoNovo.current = foco;
    verNovo(true);
    transicaoDaJanela(() => {
      router.push(
        enderecoDoMural({
          ...atual.current,
          aviso: null,
          passo: null,
          novo: true,
        }),
        { scroll: false },
      );
    });
  };
  const fecharNovo = () => {
    fechou.current = true;
    verNovo(false);
    transicaoDaJanela(() => {
      router.replace(enderecoDoMural({ ...atual.current, novo: false }), {
        scroll: false,
      });
    });
  };
  /** Publicado: a pessoa fica na aba em que estava, com o aviso novo aberto. */
  const depoisDePublicar = (id: string) => {
    verNovo(false);
    pelaTela.current = false;
    verNaJanela(id);
    transicaoDaJanela(() => {
      router.replace(
        enderecoDoMural({ ...atual.current, novo: false, aviso: id }),
        { scroll: false },
      );
    });
  };

  // O FOCO DEPOIS DE FECHAR UMA JANELA. Quem a abriu por uma linha recebe o
  // foco de volta do próprio diálogo. Mas a linha pode ter saído (arquivar;
  // ler, que a leva para outra página), e quem chegou pelo link ou acabou de
  // publicar não tem linha de origem: aí o foco cairia no corpo da página, e
  // vai para o título.
  const fechou = useRef(false);
  useEffect(() => {
    if (naJanela || novo || !fechou.current) return;
    fechou.current = false;
    // Depois de a janela sumir (160 ms) e de o diálogo devolver o foco.
    const espera = setTimeout(() => {
      const ativo = document.activeElement;
      if (ativo && ativo !== document.body && ativo.isConnected) return;
      const h1 = tudo.current?.parentElement?.querySelector<HTMLElement>("h1");
      h1?.setAttribute("tabindex", "-1");
      h1?.focus();
    }, 300);
    return () => clearTimeout(espera);
  }, [naJanela, novo]);

  const { itens, total } = lista;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const primeira = estado.pagina * porPagina + 1;
  const enderecoDe = (id: string) => enderecoDoMural({ ...estado, aviso: id });
  const linkDoAviso = (a: { id: string; titulo: string }, classe: string) => (
    <Link
      href={enderecoDe(a.id)}
      // Sem busca antecipada: o endereço do aviso é o mesmo da lista, e não
      // há por que lê-la de novo para cada linha.
      prefetch={false}
      scroll={false}
      onClick={aoClicarNoAviso(a.id)}
      data-aviso-link
      className={classe}
    >
      <span className="whitespace-normal wrap-anywhere">{a.titulo}</span>
    </Link>
  );

  const vazio = (
    <div className="grid justify-items-center gap-2 px-4 py-10 text-center">
      <p className="font-semibold">
        {lista.aba === "mural"
          ? "Nenhum aviso no mural"
          : "Nenhum aviso publicado"}
      </p>
      <p className="text-apoio">
        {lista.aba === "mural"
          ? "Quando houver um aviso para você, ele aparece aqui."
          : "O que você publicar aparece aqui, com quantos leram."}
      </p>
      {podePublicar && (
        <Botao
          variante="secundario"
          className="mt-2"
          onClick={(e) => abrirNovo(e.currentTarget)}
        >
          Novo aviso
        </Botao>
      )}
    </div>
  );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Mural"
        primario={
          podePublicar
            ? {
                rotulo: "Novo aviso",
                icone: <Plus aria-hidden="true" />,
                cria: true,
                fazer: abrirNovo,
              }
            : undefined
        }
      />

      <div
        ref={tudo}
        data-mural
        className="@container/mural mt-4 grid grid-cols-1 gap-4"
      >
        {podePublicar && (
          <Abas
            valor={aba}
            aoMudar={(a) => {
              const escolhida = a === "cuido" ? "cuido" : null;
              transicao(() => {
                verAba(escolhida ?? "mural");
                router.push(enderecoDoMural({ aba: escolhida }), {
                  scroll: false,
                });
              });
            }}
          >
            <ListaDeAbas rotulo="Avisos">
              {ABAS.map(([valor, nome]) => (
                <Aba key={valor} valor={valor}>
                  {nome}
                </Aba>
              ))}
            </ListaDeAbas>
          </Abas>
        )}

        <output className="sr-only">
          {indo ? "Carregando…" : total === 1 ? "1 aviso" : `${total} avisos`}
        </output>

        <div
          ref={medir}
          data-moldura-da-lista
          aria-busy={indo || undefined}
          className={cn(
            "overflow-hidden rounded-cartao border border-borda bg-tela transition-opacity",
            indo && "opacity-60",
          )}
        >
          {itens.length === 0 ? (
            vazio
          ) : emLinhas ? (
            // As etiquetas, o título, o começo do texto (só em No mural) e, por
            // fim, onde e período (para quem cuida, também quantos leram).
            <ul aria-label="Avisos">
              {lista.aba === "mural"
                ? lista.itens.map((a) => (
                    <li
                      key={a.id}
                      data-linha={a.id}
                      className="grid grid-cols-1 gap-1 border-b border-borda px-4 py-3 last:border-b-0"
                    >
                      {(a.prioridade === "importante" || !a.lido) && (
                        <span className="flex flex-wrap items-center gap-2">
                          {a.prioridade === "importante" && (
                            <EtiquetaImportante />
                          )}
                          {!a.lido && (
                            <EtiquetaNaoLido mudou={a.mudouDepoisDeLido} />
                          )}
                        </span>
                      )}
                      {linkDoAviso(
                        a,
                        "flex min-h-comando items-center rounded-md font-medium",
                      )}
                      {/* O começo do texto, como na tela de antes: até três
                          linhas. Inteiro, só na janela. */}
                      {a.comeco && (
                        <span className="line-clamp-3 wrap-anywhere">
                          {a.comeco}
                        </span>
                      )}
                      <span className="text-apoio wrap-anywhere">
                        {lugarDe(a)} · {periodo(a)}
                      </span>
                    </li>
                  ))
                : lista.itens.map((a) => (
                    <li
                      key={a.id}
                      data-linha={a.id}
                      className="grid grid-cols-1 gap-1 border-b border-borda px-4 py-3 last:border-b-0"
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <EtiquetaDaSituacao situacao={a.situacao} />
                        {a.prioridade === "importante" && (
                          <EtiquetaImportante />
                        )}
                      </span>
                      {linkDoAviso(
                        a,
                        "flex min-h-comando items-center rounded-md font-medium",
                      )}
                      <span className="text-apoio wrap-anywhere">
                        {lugarDe(a)} · {periodo(a)}
                      </span>
                      <span className="whitespace-normal wrap-anywhere">
                        {leituras(a)}
                      </span>
                    </li>
                  ))}
            </ul>
          ) : lista.aba === "mural" ? (
            <table className={TABELA}>
              <caption className="sr-only">Avisos no mural</caption>
              <thead>
                <tr>
                  <th scope="col" className={TH}>
                    Aviso
                  </th>
                  <th scope="col" className={cn(TH, "w-56")}>
                    Onde
                  </th>
                  <th scope="col" className={cn(TH, "w-72")}>
                    Período
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.itens.map((a) => (
                  <tr
                    key={a.id}
                    data-linha={a.id}
                    className={cn(TR, "cursor-pointer")}
                    // A linha inteira abre o aviso.
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button, a"))
                        return;
                      abrirAviso(
                        a.id,
                        e.currentTarget.querySelector<HTMLElement>(
                          "[data-aviso-link]",
                        ),
                      );
                    }}
                  >
                    <td className={cn(TD, "py-2")}>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                        {linkDoAviso(
                          a,
                          "inline-flex min-h-comando min-w-0 items-center rounded-md font-medium",
                        )}
                        {a.prioridade === "importante" && (
                          <EtiquetaImportante />
                        )}
                        {!a.lido && (
                          <EtiquetaNaoLido mudou={a.mudouDepoisDeLido} />
                        )}
                      </span>
                      {a.comeco && (
                        <span className="line-clamp-2 whitespace-normal text-apoio wrap-anywhere">
                          {a.comeco}
                        </span>
                      )}
                    </td>
                    <td className={cn(TD, "py-2")}>
                      <span className={QUEBRA}>{lugarDe(a)}</span>
                    </td>
                    <td className={cn(TD, "py-2")}>
                      <span className={QUEBRA}>{periodo(a)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className={TABELA}>
              <caption className="sr-only">Avisos que cuido</caption>
              <thead>
                <tr>
                  <th scope="col" className={TH}>
                    Aviso
                  </th>
                  <th scope="col" className={cn(TH, "w-40")}>
                    Situação
                  </th>
                  <th scope="col" className={cn(TH, "w-52")}>
                    Onde
                  </th>
                  <th scope="col" className={cn(TH, "w-56")}>
                    Período
                  </th>
                  <th scope="col" className={cn(TH, "w-44")}>
                    Leram
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.itens.map((a) => (
                  <tr
                    key={a.id}
                    data-linha={a.id}
                    className={cn(TR, "cursor-pointer")}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button, a"))
                        return;
                      abrirAviso(
                        a.id,
                        e.currentTarget.querySelector<HTMLElement>(
                          "[data-aviso-link]",
                        ),
                      );
                    }}
                  >
                    <td className={cn(TD, "py-2")}>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                        {linkDoAviso(
                          a,
                          "inline-flex min-h-comando min-w-0 items-center rounded-md font-medium",
                        )}
                        {a.prioridade === "importante" && (
                          <EtiquetaImportante />
                        )}
                      </span>
                    </td>
                    <td className={TD}>
                      <EtiquetaDaSituacao situacao={a.situacao} />
                    </td>
                    <td className={cn(TD, "py-2")}>
                      <span className={QUEBRA}>{lugarDe(a)}</span>
                    </td>
                    <td className={cn(TD, "py-2")}>
                      <span className={QUEBRA}>{periodo(a)}</span>
                    </td>
                    <td className={cn(TD, "py-2 whitespace-normal")}>
                      <span className={QUEBRA}>{leram(a.leituras)}</span>
                      {a.leiturasAntesDaEdicao > 0 && (
                        <span className={cn(QUEBRA, "text-apoio")}>
                          {leram(a.leiturasAntesDaEdicao)} só antes da edição
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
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
                disabled={!lista.temMais || indo}
                onClick={() => ir({ pagina: estado.pagina + 1 })}
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </BotaoIcone>
            </div>
          </div>
        </div>
      </div>

      {naJanela && (
        <JanelaDoAviso
          // Outro aviso, outra janela: nada do anterior fica.
          key={naJanela}
          id={naJanela}
          titulo={itens.find((a) => a.id === naJanela)?.titulo}
          // O passo só vale depois de o endereço ser deste aviso.
          editando={estado.aviso === naJanela && estado.passo === "editar"}
          aoEditar={editar}
          aoFechar={fecharAviso}
          aoArquivar={depoisDeArquivar}
          devolverFocoA={origem.current}
        />
      )}

      {novo && podePublicar && (
        <Dialogo
          aberto
          aoFechar={fecharNovo}
          largura="formulario"
          titulo="Novo aviso"
          perguntaAoFechar="novo"
          devolverFocoA={origemDoNovo.current}
          // Os botões ficam no rodapé da janela, fora do que rola: continuam à
          // vista no celular. O de enviar acha o formulário pelo id.
          rodape={
            <>
              <BotaoQueFecha
                variante="secundario"
                disabled={publicando}
                data-fechar
                onClick={fecharNovo}
              >
                Cancelar
              </BotaoQueFecha>
              <Botao
                type="submit"
                form={idDoNovo}
                carregando={publicando}
                // Sem as opções de lugar o formulário ainda não chegou.
                disabled={!opcoes}
              >
                Publicar aviso
              </Botao>
            </>
          }
        >
          {opcoes ? (
            <FormularioDeAviso
              id={idDoNovo}
              aoEnviando={setPublicando}
              opcoes={opcoes}
              hoje={hoje}
              aoDarCerto={depoisDePublicar}
            />
          ) : (
            <FormularioEsperando />
          )}
        </Dialogo>
      )}
    </>
  );
}
