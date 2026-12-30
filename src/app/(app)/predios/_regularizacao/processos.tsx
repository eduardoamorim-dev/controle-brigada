"use client";

import {
  Archive,
  CalendarClock,
  FileCheck,
  Link2,
  Pencil,
  TriangleAlert,
  Unlink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  enderecoDaFicha,
  enderecoDePredios,
  lerEstadoDaFicha,
  lerEstadoDePredios,
} from "@/modulos/predios/endereco";
import {
  listarMaisProcessos,
  verExigencias,
  verVistorias,
} from "@/modulos/regularizacao/acoes";
import type { ProcessoNaLista } from "@/modulos/regularizacao/consulta";
import type { ExigenciaNaLista } from "@/modulos/regularizacao/exigencias";
import {
  SITUACOES_ABERTAS,
  TIPOS_DE_PROCESSO,
} from "@/modulos/regularizacao/regras";
import type { VistoriaNaLista } from "@/modulos/regularizacao/vistorias";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { useEstreito } from "@/ui/use-estreito";
import { useLargura } from "@/ui/use-largura";
import { parametrosDaqui, useJanelaNoEndereco } from "../janela-no-endereco";
import { DUAS_LINHAS, dataCurta, TRACO } from "../situacao";
import type { OndeEstaATabela } from "./documentos";
import {
  ConfirmarArquivo as ArquivarExigencia,
  Exigencias,
  JanelaDaExigencia,
  type PedidoDeExigencia,
} from "./exigencias";
import {
  ConfirmarArquivo,
  JanelaDoProcesso,
  SituacaoDoProcessoNaTela,
} from "./janelas-do-processo";
import { usePaginas } from "./paginas";
import { DesligarDocumento, LigarDocumento } from "./vinculo";
import {
  ConfirmarArquivo as ArquivarVistoria,
  JanelaDaVistoria,
  type PedidoDeVistoria,
  Vistorias,
} from "./vistorias";

type Passo = {
  o: "atualizar" | "arquivar" | "ligar" | "desligar";
  processo: ProcessoNaLista;
  foco: HTMLElement | null;
};

export function TabelaDeProcessos({
  itens,
  total,
  temMais,
  filtros,
  ondeGerir,
  onde,
  hoje,
  aberto,
  aoRegistrarDocumento,
}: {
  itens: ProcessoNaLista[];
  total: number;
  temMais: boolean;
  filtros: { edificacaoId: string; situacao?: string };
  ondeGerir: { id: string; nome: string }[];
  onde: OndeEstaATabela;
  hoje: Data;
  /** O `processo` do endereço, já lido pelo id no servidor. */
  aberto: ProcessoNaLista | null;
  /** A janela do documento é de quem chama. */
  aoRegistrarDocumento: (p: ProcessoNaLista, foco: HTMLElement | null) => void;
}) {
  const estreito = useEstreito();
  // Quem decide é a largura da lista. As colunas fixas somam 648 px: abaixo
  // de 53 rem sobraria menos de 200 para o nome do processo, e aí valem as
  // linhas do celular. Cada coluna a mais só entra quando sobra esse tanto.
  const [largura, medir] = useLargura();
  // Antes de medir (no servidor e até a página responder) vão as duas formas,
  // e o CSS esconde uma pelo mesmo corte: assim a lista já nasce como vai
  // ficar. Medida a largura, sobra só uma.
  const emLinhas = estreito || largura === null || largura < 53;
  const emTabela = !estreito && (largura === null || largura >= 53);
  const daLista = onde.tipo === "lista";
  const {
    todos,
    temMais: haMais,
    buscando,
    falha,
    mostrarMais,
  } = usePaginas(itens, temMais, filtros, (pagina) =>
    listarMaisProcessos({ ...filtros, pagina }),
  );

  // Aberto por link, o processo pode ser de outro prédio: a ficha não o mostra.
  const doLink =
    aberto &&
    (onde.tipo === "lista" || aberto.edificacaoId === onde.edificacaoId)
      ? aberto
      : null;
  const achar = (id: string) =>
    todos.find((p) => p.id === id) ?? (doLink?.id === id ? doLink : undefined);

  const janela = useJanelaNoEndereco<string>({
    doEndereco: doLink?.id ?? null,
    ler: () =>
      (onde.tipo === "lista" ? lerEstadoDePredios : lerEstadoDaFicha)(
        parametrosDaqui(),
      ).processo,
    endereco: (processo) =>
      onde.tipo === "lista"
        ? enderecoDePredios({
            ...lerEstadoDePredios(parametrosDaqui()),
            processo,
          })
        : enderecoDaFicha(onde.edificacaoId, {
            ...lerEstadoDaFicha(parametrosDaqui()),
            processo,
          }),
  });
  const [passo, setPasso] = useState<Passo>();
  const fechar = () => setPasso(undefined);
  // O formulário de exigência ou de vistoria, no lugar da janela do processo.
  const router = useRouter();
  const [dentro, setDentro] = useState<
    | {
        processo: string;
        de: "exigencia";
        pedido: PedidoDeExigencia;
        /**
         * O item como está agora: começa com o que foi pedido e é relido
         * depois de uma recusa. `null` quando saiu da lista.
         */
        atual?: ExigenciaNaLista | null;
      }
    | {
        processo: string;
        de: "vistoria";
        pedido: PedidoDeVistoria;
        atual?: VistoriaNaLista | null;
      }
  >();
  const voltar = () => setDentro(undefined);

  const predio = (p: ProcessoNaLista) => `${p.unidade} › ${p.edificacao}`;
  const nome = (p: ProcessoNaLista) => TIPOS_DE_PROCESSO[p.tipo];

  const acoesDe = (p: ProcessoNaLista): Acao[] => {
    const gere = p.gerir && !p.arquivado;
    const pedir = (o: Passo["o"]) => (foco: HTMLElement | null) =>
      setPasso({ o, processo: p, foco });
    const acoes: (Acao | false)[] = [
      gere && { rotulo: "Atualizar", icone: Pencil, fazer: pedir("atualizar") },
      p.podeRegistrarDocumento && {
        rotulo: "Registrar o documento",
        icone: FileCheck,
        fazer: (foco) => aoRegistrarDocumento(p, foco),
      },
      p.podeLigarDocumento && {
        rotulo: "Ligar documento que já existe",
        icone: Link2,
        fazer: pedir("ligar"),
      },
      p.podeDesligarDocumento && {
        rotulo: "Desligar documento",
        icone: Unlink,
        fazer: pedir("desligar"),
      },
      gere && { rotulo: "Arquivar", icone: Archive, fazer: pedir("arquivar") },
    ];
    return acoes.filter((a) => a !== false);
  };

  const marcas = (p: ProcessoNaLista) => (
    <span className="flex flex-wrap gap-1">
      <SituacaoDoProcessoNaTela p={p} />
      {p.comExigencia && (
        <Etiqueta tom="atencao" icone={TriangleAlert}>
          Com exigência
        </Etiqueta>
      )}
      {p.aguardandoVistoria && (
        <Etiqueta tom="atencao" icone={CalendarClock}>
          Aguardando vistoria
        </Etiqueta>
      )}
    </span>
  );

  const noDetalhe = janela.valor ? achar(janela.valor) : undefined;
  // O formulário é da janela em que foi pedido: fechou essa (pelo "voltar" do
  // navegador, por exemplo), ele não reaparece em outra.
  if (dentro && dentro.processo !== janela.valor) setDentro(undefined);
  // Depois de uma recusa, o formulário precisa da versão de agora.
  const reler = async () => {
    router.refresh();
    if (!dentro || !("item" in dentro.pedido)) return;
    const { id } = dentro.pedido.item;
    if (dentro.de === "exigencia") {
      const item = (await verExigencias(dentro.processo)).itens.find(
        (x) => x.id === id,
      );
      // A resposta só vale para o formulário do mesmo item: outro, aberto no
      // meio tempo, não pode receber a versão deste.
      setDentro((d) =>
        d?.de === "exigencia" && "item" in d.pedido && d.pedido.item.id === id
          ? { ...d, atual: item ?? null }
          : d,
      );
    } else {
      const item = (await verVistorias(dentro.processo)).itens.find(
        (x) => x.id === id,
      );
      // A resposta só vale para o formulário do mesmo item: outro, aberto no
      // meio tempo, não pode receber a versão deste.
      setDentro((d) =>
        d?.de === "vistoria" && "item" in d.pedido && d.pedido.item.id === id
          ? { ...d, atual: item ?? null }
          : d,
      );
    }
  };
  const doPasso = passo ? achar(passo.processo.id) : undefined;
  const emAberto = (p: ProcessoNaLista) =>
    !p.arquivado && SITUACOES_ABERTAS.includes(p.situacao);

  // Quem só lê não ganha uma coluna vazia.
  const temAcoes = todos.some((p) => acoesDe(p).length > 0);

  return (
    <div ref={medir} className="@container/processos flex flex-col gap-4">
      {todos.length === 0 ? (
        <p className="text-apoio">Nenhum processo junto aos bombeiros.</p>
      ) : (
        <div
          data-moldura-da-lista
          // `relative`: a moldura corta também o que é absoluto lá dentro. O
          // texto só para leitor de tela ("Ações", na última coluna) é
          // absoluto; sem isto escapava do corte e, no instante em que a
          // tabela de computador aparece no celular, alargava a página
          // inteira. Uma janela aberta pelo endereço travava a rolagem nesse
          // instante e a página de trás ficava espremida.
          className="relative overflow-hidden rounded-cartao border border-borda bg-tela"
        >
          {emLinhas && (
            <ul
              aria-label="Processos"
              className={
                largura === null ? "@min-[53rem]/processos:hidden" : undefined
              }
            >
              {todos.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center border-b border-borda pr-1 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={(e) => janela.abrir(p.id, e.currentTarget)}
                    className="grid min-h-16 min-w-0 flex-1 content-center justify-items-start gap-1 px-4 py-2 text-left"
                  >
                    <span className="font-medium">{nome(p)}</span>
                    {marcas(p)}
                    <span className="text-leitura text-apoio wrap-anywhere">
                      {[
                        daLista && predio(p),
                        p.protocolo && `Protocolo ${p.protocolo}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                  {temAcoes && <MaisAcoes de={nome(p)} acoes={acoesDe(p)} />}
                </li>
              ))}
            </ul>
          )}
          {emTabela && (
            <table
              className={cn(
                TABELA,
                largura === null && "@max-[53rem]/processos:hidden",
              )}
            >
              <caption className="sr-only">Processos</caption>
              <thead>
                <tr>
                  <th className={TH}>Processo</th>
                  {daLista && <th className={cn(TH, "w-48")}>Prédio</th>}
                  <th className={cn(TH, "w-56")}>Situação</th>
                  <th className={cn(TH, "w-44")}>Protocolo</th>
                  <th
                    className={cn(
                      TH,
                      "hidden w-32 @min-[69rem]/processos:table-cell",
                    )}
                  >
                    Órgão
                  </th>
                  <th
                    className={cn(
                      TH,
                      "hidden w-36 @min-[61rem]/processos:table-cell",
                    )}
                  >
                    Protocolado em
                  </th>
                  <th
                    className={cn(
                      TH,
                      "hidden w-48 @min-[81rem]/processos:table-cell",
                    )}
                  >
                    Documento registrado
                  </th>
                  {temAcoes && (
                    <th className={cn(TH, "w-14 px-1")}>
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {todos.map((p) => (
                  <tr
                    key={p.id}
                    className={cn(TR, "cursor-pointer")}
                    onClick={(e) => {
                      const alvo = e.target as HTMLElement;
                      if (alvo.closest("button, a, [role=menu]")) return;
                      janela.abrir(
                        p.id,
                        e.currentTarget.querySelector<HTMLElement>("button"),
                      );
                    }}
                  >
                    <td className={TD}>
                      <button
                        type="button"
                        className={cn(
                          DUAS_LINHAS,
                          "rounded-md text-left font-medium",
                        )}
                        title={nome(p)}
                        onClick={(e) => janela.abrir(p.id, e.currentTarget)}
                      >
                        {nome(p)}
                      </button>
                    </td>
                    {daLista && (
                      <td className={cn(TD, "text-apoio")}>
                        <span className={DUAS_LINHAS} title={predio(p)}>
                          {predio(p)}
                        </span>
                      </td>
                    )}
                    <td className={cn(TD, "py-1")}>{marcas(p)}</td>
                    <td className={TD}>
                      <span
                        className={DUAS_LINHAS}
                        title={p.protocolo ?? undefined}
                      >
                        {p.protocolo ?? TRACO}
                      </span>
                    </td>
                    <td
                      className={cn(
                        TD,
                        "hidden truncate @min-[69rem]/processos:table-cell",
                      )}
                    >
                      {p.orgao ?? TRACO}
                    </td>
                    <td
                      className={cn(
                        TD,
                        "hidden tabular-nums @min-[61rem]/processos:table-cell",
                      )}
                    >
                      {p.protocoladoEm ? dataCurta(p.protocoladoEm) : TRACO}
                    </td>
                    <td
                      className={cn(
                        TD,
                        "hidden truncate text-apoio @min-[81rem]/processos:table-cell",
                      )}
                    >
                      {p.documento?.nome ?? TRACO}
                    </td>
                    {temAcoes && (
                      <td className={cn(TD, "px-1 text-right")}>
                        <MaisAcoes de={nome(p)} acoes={acoesDe(p)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-borda px-4 py-2">
            <span className="text-leitura text-apoio">
              {total === 1 ? "1 processo" : `${total} processos`}
            </span>
            {haMais && (
              <Botao
                variante="secundario"
                carregando={buscando}
                onClick={mostrarMais}
                className="ml-auto"
              >
                Mostrar mais processos
              </Botao>
            )}
          </div>
        </div>
      )}
      <AvisoDeErro mensagem={falha} />

      {noDetalhe && !passo && !dentro && (
        <Dialogo
          aberto
          aoFechar={janela.fechar}
          devolverFocoA={janela.foco}
          largura="detalhe"
          titulo={`Processo de ${nome(noDetalhe)}`}
          texto={predio(noDetalhe)}
          apoio={marcas(noDetalhe)}
        >
          {noDetalhe.documento && (
            <p className="wrap-anywhere">
              Documento registrado: {noDetalhe.documento.nome}
            </p>
          )}
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(
              [
                ["Protocolo", noDetalhe.protocolo],
                ["Órgão", noDetalhe.orgao],
                [
                  "Protocolado em",
                  noDetalhe.protocoladoEm && dataCurta(noDetalhe.protocoladoEm),
                ],
              ] as const
            ).map(([rotulo, valor]) => (
              <div key={rotulo} className="min-w-0">
                <dt className="text-leitura text-apoio">{rotulo}</dt>
                <dd className="wrap-anywhere">{valor ?? TRACO}</dd>
              </div>
            ))}
          </dl>
          <Exigencias
            aoSaber={() => {}}
            id={`exigencias-${noDetalhe.id}`}
            processoId={noDetalhe.id}
            processo={`${nome(noDetalhe)}, ${predio(noDetalhe)}`}
            versaoDoProcesso={noDetalhe.versao}
            emAberto={emAberto(noDetalhe)}
            somenteVer={!noDetalhe.gerir || noDetalhe.arquivado}
            hoje={hoje}
            aoPedir={(pedido) =>
              setDentro({
                processo: noDetalhe.id,
                de: "exigencia",
                pedido,
                atual: "item" in pedido ? pedido.item : undefined,
              })
            }
          />
          <Vistorias
            aoSaber={() => {}}
            id={`vistorias-${noDetalhe.id}`}
            processoId={noDetalhe.id}
            processo={`${nome(noDetalhe)}, ${predio(noDetalhe)}`}
            versaoDoProcesso={noDetalhe.versao}
            emAberto={emAberto(noDetalhe)}
            somenteVer={!noDetalhe.gerir || noDetalhe.arquivado}
            hoje={hoje}
            aoPedir={(pedido) =>
              setDentro({
                processo: noDetalhe.id,
                de: "vistoria",
                pedido,
                atual: "item" in pedido ? pedido.item : undefined,
              })
            }
          />
        </Dialogo>
      )}

      {noDetalhe &&
        dentro?.de === "exigencia" &&
        (dentro.pedido.o === "arquivar" ? (
          <ArquivarExigencia
            item={dentro.atual ?? dentro.pedido.item}
            sumiu={dentro.atual === null}
            foco={janela.foco}
            aoMudar={reler}
            aoFechar={voltar}
          />
        ) : (
          <JanelaDaExigencia
            processoId={noDetalhe.id}
            processo={`${nome(noDetalhe)}, ${predio(noDetalhe)}`}
            editando={
              dentro.pedido.o === "editar" ? dentro.pedido.item : undefined
            }
            item={dentro.atual ?? undefined}
            foco={janela.foco}
            aoMudar={reler}
            aoFechar={voltar}
          />
        ))}
      {noDetalhe &&
        dentro?.de === "vistoria" &&
        (dentro.pedido.o === "arquivar" ? (
          <ArquivarVistoria
            item={dentro.atual ?? dentro.pedido.item}
            sumiu={dentro.atual === null}
            foco={janela.foco}
            aoMudar={reler}
            aoFechar={voltar}
          />
        ) : (
          <JanelaDaVistoria
            processoId={noDetalhe.id}
            processo={`${nome(noDetalhe)}, ${predio(noDetalhe)}`}
            editando={
              dentro.pedido.o === "editar" ? dentro.pedido.item : undefined
            }
            item={dentro.atual ?? undefined}
            hoje={hoje}
            foco={janela.foco}
            aoMudar={reler}
            aoFechar={voltar}
          />
        ))}

      {passo?.o === "atualizar" && (
        <JanelaDoProcesso
          processo={doPasso}
          ondeGerir={ondeGerir}
          edificacaoInicial=""
          hoje={hoje}
          foco={passo.foco}
          aoFechar={fechar}
        />
      )}
      {passo?.o === "arquivar" && (
        <ConfirmarArquivo
          processo={doPasso ?? passo.processo}
          sumiu={!doPasso || doPasso.arquivado}
          foco={passo.foco}
          aoFechar={fechar}
        />
      )}
      {passo?.o === "ligar" && (
        <LigarDocumento
          processoId={passo.processo.id}
          processo={`${nome(passo.processo)}, ${predio(passo.processo)}`}
          foco={passo.foco}
          aoFechar={fechar}
        />
      )}
      {passo?.o === "desligar" && passo.processo.documento && (
        <DesligarDocumento
          documento={doPasso?.documento ?? passo.processo.documento}
          sumiu={!doPasso?.documento}
          foco={passo.foco}
          aoFechar={fechar}
        />
      )}
    </div>
  );
}
