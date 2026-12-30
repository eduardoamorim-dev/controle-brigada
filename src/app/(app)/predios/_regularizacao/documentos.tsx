"use client";

import {
  Archive,
  ArchiveRestore,
  FileText,
  Pencil,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  enderecoDaFicha,
  enderecoDePredios,
  lerEstadoDaFicha,
  lerEstadoDePredios,
} from "@/modulos/predios/endereco";
import {
  arquivarDocumento,
  type EstadoDaRegularizacao,
  listarMaisDocumentos,
  reativarDocumento,
} from "@/modulos/regularizacao/acoes";
import type { DocumentoNaLista } from "@/modulos/regularizacao/consulta";
import { nomeDoDocumento } from "@/modulos/regularizacao/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";
import { EstadoVazio } from "@/ui/estado-vazio";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { useEstreito } from "@/ui/use-estreito";
import { useLargura } from "@/ui/use-largura";
import { useEnvio } from "../../use-envio";
import { parametrosDaqui, useJanelaNoEndereco } from "../janela-no-endereco";
import { DUAS_LINHAS, dataCurta, TRACO } from "../situacao";
import { JanelaDoDocumento } from "./janela";
import { JanelaDeLeitura } from "./janela-de-leitura";
import { usePaginas } from "./paginas";
import {
  emVigor,
  origemNoProcesso,
  SituacaoDoDocumentoNaTela,
} from "./situacao-do-documento";
import { DesligarDocumento } from "./vinculo";

/** A mesma tabela na ficha (prédio fixo) e na lista (coluna "Prédio"). */
export type OndeEstaATabela =
  | { tipo: "ficha"; edificacaoId: string }
  | { tipo: "lista" };

export type FiltrosDosDocumentos = {
  edificacaoId: string;
  tipo: string;
  situacao: string;
};

/** As linhas de documento que estão à vista numa lista. */
const linhasDe = (lista: Element | null) =>
  [...(lista?.querySelectorAll<HTMLElement>("[data-documento]") ?? [])].filter(
    (l) => l.getClientRects().length > 0,
  );

export function TabelaDeDocumentos({
  itens,
  total,
  temMais,
  filtros,
  ondeGerir,
  onde,
  hoje,
  aberto,
}: {
  itens: DocumentoNaLista[];
  total: number;
  temMais: boolean;
  filtros: FiltrosDosDocumentos;
  ondeGerir: { id: string; nome: string }[];
  onde: OndeEstaATabela;
  hoje: Data;
  /** O `documento` do endereço, já lido pelo id no servidor. */
  aberto: DocumentoNaLista | null;
}) {
  const router = useRouter();
  const recado = useRecado();
  const estreito = useEstreito();
  // Quem decide é a largura da lista. As colunas fixas somam 600 px: abaixo
  // de 52 rem sobraria menos de 220 para o nome do documento, e aí valem as
  // linhas do celular. Cada coluna a mais só entra quando sobra esse tanto.
  const [largura, medir] = useLargura();
  // Antes de medir (no servidor e até a página responder) vão as duas formas,
  // e o CSS esconde uma pelo mesmo corte: assim a lista já nasce como vai
  // ficar. Medida a largura, sobra só uma.
  const emLinhas = estreito || largura === null || largura < 52;
  const emTabela = !estreito && (largura === null || largura >= 52);
  const daLista = onde.tipo === "lista";
  const {
    todos,
    temMais: haMais,
    buscando,
    falha,
    mostrarMais,
  } = usePaginas(itens, temMais, filtros, (pagina) =>
    listarMaisDocumentos({ ...filtros, pagina }),
  );

  // Aberto por link, o documento pode ser de outro prédio que a pessoa também
  // vê: a ficha não o mostra.
  const doLink =
    aberto &&
    (onde.tipo === "lista" || aberto.edificacaoId === onde.edificacaoId)
      ? aberto
      : null;
  const achar = (id: string) =>
    todos.find((d) => d.id === id) ?? (doLink?.id === id ? doLink : undefined);

  const janela = useJanelaNoEndereco<string>({
    doEndereco: doLink?.id ?? null,
    ler: () =>
      (onde.tipo === "lista" ? lerEstadoDePredios : lerEstadoDaFicha)(
        parametrosDaqui(),
      ).documento,
    endereco: (documento) =>
      onde.tipo === "lista"
        ? enderecoDePredios({
            ...lerEstadoDePredios(parametrosDaqui()),
            documento,
          })
        : enderecoDaFicha(onde.edificacaoId, {
            ...lerEstadoDaFicha(parametrosDaqui()),
            documento,
          }),
  });

  // Renovar e desligar não têm endereço: são passos de quem já está na lista.
  const [renovar, setRenovar] = useState<{
    de: DocumentoNaLista;
    foco: HTMLElement | null;
  }>();
  const [desligar, setDesligar] = useState<{
    de: DocumentoNaLista;
    foco: HTMLElement | null;
  }>();

  const situacao = useEnvio<EstadoDaRegularizacao>(
    (_, dados) =>
      (dados.get("o") === "reativar" ? reativarDocumento : arquivarDocumento)(
        {},
        dados,
      ),
    (r) => {
      if (r.aviso) recado(r.aviso);
      router.refresh();
    },
    (r) => {
      if (r.recusa === "versao" || r.recusa === "indisponivel") {
        router.refresh();
      }
    },
  );
  // Arquivar e Reativar saem do "⋯" sem janela: o menu se fecha, o botão
  // trava ou a linha sai da lista, e o foco caía no corpo da página. Aqui
  // fica quem pediu: o documento, a linha em que ele estava e a lista.
  const pedido = useRef<{ id: string; linha: number; lista: Element | null }>(
    undefined,
  );
  const mudarSituacao = (
    d: DocumentoNaLista,
    o: "arquivar" | "reativar",
    gatilho: HTMLElement | null,
  ) => {
    const lista = gatilho?.closest("[data-documentos]") ?? null;
    pedido.current = {
      id: d.id,
      linha: linhasDe(lista).findIndex((l) => l.dataset.documento === d.id),
      lista,
    };
    const dados = new FormData();
    dados.set("id", d.id);
    dados.set("versao", String(d.versao));
    dados.set("o", o);
    situacao.enviar(dados);
  };

  // Com a resposta na tela, o foco perdido volta: ao "⋯" do mesmo documento,
  // se ele ficou na lista; senão ao da linha que subiu para o lugar dele (ou
  // ao da última); com a lista vazia, ao título, que não dispara nada com um
  // Enter a mais. Quem já levou o foco a outro lugar fica onde está.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a lista redesenhada é o sinal
  useEffect(() => {
    const p = pedido.current;
    if (!p || situacao.enviando) return;
    const quadro = requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const linhas = linhasDe(p.lista);
      const linha =
        linhas.find((l) => l.dataset.documento === p.id) ??
        linhas[p.linha] ??
        linhas.at(-1);
      const menu = linha?.querySelector<HTMLElement>(
        "button[aria-haspopup=menu]",
      );
      if (menu) return menu.focus();
      const titulo = [
        ...document.querySelectorAll<HTMLElement>("main h1"),
      ].find((h) => h.offsetParent);
      titulo?.setAttribute("tabindex", "-1");
      titulo?.focus();
    });
    // A lista ainda pode mudar depois da resposta (a página relida chega
    // em seguida): o pedido vale por mais um instante.
    const prazo = setTimeout(() => {
      if (pedido.current === p) pedido.current = undefined;
    }, 1500);
    return () => {
      cancelAnimationFrame(quadro);
      clearTimeout(prazo);
    };
  }, [situacao.enviando, todos]);

  const acoesDe = (d: DocumentoNaLista): Acao[] => {
    if (!d.gerir) return [];
    const acoes: (Acao | false)[] = [
      d.situacao !== "arquivado" && {
        rotulo: "Editar",
        icone: Pencil,
        fazer: (foco) => janela.abrir(d.id, foco),
      },
      emVigor(d) && {
        rotulo: "Renovar",
        icone: RefreshCw,
        fazer: (foco) => setRenovar({ de: d, foco }),
      },
      Boolean(d.processo) && {
        rotulo: "Desligar do processo",
        icone: Unlink,
        fazer: (foco) => setDesligar({ de: d, foco }),
      },
      d.situacao === "arquivado"
        ? {
            rotulo: "Reativar",
            icone: ArchiveRestore,
            fazer: (foco) => mudarSituacao(d, "reativar", foco),
          }
        : {
            rotulo: "Arquivar",
            icone: Archive,
            fazer: (foco) => mudarSituacao(d, "arquivar", foco),
          },
    ];
    return acoes.filter((a) => a !== false);
  };

  const documento = janela.valor ? achar(janela.valor) : undefined;
  const comFiltro = Boolean(
    (daLista && filtros.edificacaoId) || filtros.tipo || filtros.situacao,
  );
  const variasUnidades = new Set(todos.map((d) => d.unidade)).size > 1;
  const predio = (d: DocumentoNaLista) =>
    [variasUnidades && d.unidade, d.edificacao].filter(Boolean).join(" › ");
  const data = (v: string | null) => (v ? dataCurta(v) : TRACO);
  const protocolo = (d: DocumentoNaLista) =>
    d.processo ? (d.processo.protocolo ?? "Sem protocolo") : TRACO;
  const nomeQueAbre = (d: DocumentoNaLista) => (
    <button
      type="button"
      className={cn(
        DUAS_LINHAS,
        "rounded-md text-left align-middle font-medium",
      )}
      title={nomeDoDocumento(d)}
      onClick={(e) => janela.abrir(d.id, e.currentTarget)}
    >
      {nomeDoDocumento(d)}
    </button>
  );

  // Quem só lê não ganha uma coluna vazia.
  const temAcoes = todos.some((d) => acoesDe(d).length > 0);

  return (
    <div
      ref={medir}
      data-documentos
      className="@container/documentos flex flex-col gap-4"
    >
      <AvisoDeErro mensagem={situacao.recusa} resposta={situacao.estado} />
      {todos.length === 0 ? (
        <EstadoVazio
          icone={FileText}
          titulo={
            comFiltro
              ? "Nenhum documento com esses filtros"
              : "Nenhum documento registrado"
          }
          texto={
            comFiltro
              ? "Mude os filtros para ver outros."
              : ondeGerir.length > 0
                ? "Registre o AVCB, o projeto aprovado e os laudos de cada prédio para acompanhar o vencimento."
                : "Quando alguém registrar os documentos dos prédios, eles aparecem aqui."
          }
        />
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
              aria-label="Documentos"
              className={
                largura === null ? "@min-[52rem]/documentos:hidden" : undefined
              }
            >
              {todos.map((d) => (
                <li
                  key={d.id}
                  data-documento={d.id}
                  className="flex items-center border-b border-borda pr-1 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={(e) => janela.abrir(d.id, e.currentTarget)}
                    className="grid min-h-16 min-w-0 flex-1 content-center justify-items-start gap-1 px-4 py-2 text-left"
                  >
                    <span className="font-medium wrap-anywhere">
                      {nomeDoDocumento(d)}
                    </span>
                    <SituacaoDoDocumentoNaTela d={d} hoje={hoje} />
                    <span className="text-leitura text-apoio wrap-anywhere">
                      {[
                        daLista && predio(d),
                        d.venceEm && `Vence em ${dataCurta(d.venceEm)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {d.substituidoPor && (
                      <span className="text-leitura text-apoio wrap-anywhere">
                        Substituído por {d.substituidoPor.nome}
                      </span>
                    )}
                    {d.processo && (
                      <span className="text-leitura text-apoio wrap-anywhere">
                        {origemNoProcesso(d.processo)}
                      </span>
                    )}
                  </button>
                  {temAcoes && (
                    <MaisAcoes de={nomeDoDocumento(d)} acoes={acoesDe(d)} />
                  )}
                </li>
              ))}
            </ul>
          )}
          {emTabela && (
            <table
              className={cn(
                TABELA,
                largura === null && "@max-[52rem]/documentos:hidden",
              )}
            >
              <caption className="sr-only">Documentos</caption>
              <thead>
                <tr>
                  <th className={TH}>Documento</th>
                  {daLista && <th className={cn(TH, "w-56")}>Prédio</th>}
                  <th className={cn(TH, "w-52")}>Situação</th>
                  <th
                    className={cn(
                      TH,
                      "hidden w-32 @min-[68rem]/documentos:table-cell",
                    )}
                  >
                    Emitido em
                  </th>
                  {/* 128: a data cabe sem entrar no recuo. */}
                  <th className={cn(TH, "w-32")}>Vence em</th>
                  <th
                    className={cn(
                      TH,
                      "hidden w-36 @min-[61rem]/documentos:table-cell",
                    )}
                  >
                    Processo
                  </th>
                  {temAcoes && (
                    <th className={cn(TH, "w-14 px-1")}>
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {todos.map((d) => (
                  <tr
                    key={d.id}
                    data-documento={d.id}
                    className={cn(TR, "cursor-pointer")}
                    onClick={(e) => {
                      const alvo = e.target as HTMLElement;
                      if (alvo.closest("button, a, [role=menu]")) return;
                      janela.abrir(
                        d.id,
                        e.currentTarget.querySelector<HTMLElement>("button"),
                      );
                    }}
                  >
                    <td className={cn(TD, "py-1")}>
                      {nomeQueAbre(d)}
                      {d.substituidoPor && (
                        <span className="block text-leitura whitespace-normal text-apoio wrap-anywhere">
                          Substituído por {d.substituidoPor.nome}
                        </span>
                      )}
                      {/* A coluna Processo some na tabela estreita. */}
                      {d.processo && (
                        <span className="block text-leitura whitespace-normal text-apoio wrap-anywhere @min-[61rem]/documentos:hidden">
                          {origemNoProcesso(d.processo)}
                        </span>
                      )}
                    </td>
                    {daLista && (
                      <td className={cn(TD, "text-apoio")}>
                        <span className={DUAS_LINHAS} title={predio(d)}>
                          {predio(d)}
                        </span>
                      </td>
                    )}
                    <td className={TD}>
                      <SituacaoDoDocumentoNaTela d={d} hoje={hoje} />
                    </td>
                    <td
                      className={cn(
                        TD,
                        "hidden tabular-nums @min-[68rem]/documentos:table-cell",
                      )}
                    >
                      {data(d.emitidoEm)}
                    </td>
                    <td className={cn(TD, "tabular-nums")}>
                      {data(d.venceEm)}
                    </td>
                    <td
                      className={cn(
                        TD,
                        "hidden text-apoio @min-[61rem]/documentos:table-cell",
                      )}
                    >
                      <span className={DUAS_LINHAS} title={protocolo(d)}>
                        {protocolo(d)}
                      </span>
                    </td>
                    {temAcoes && (
                      <td className={cn(TD, "px-1 text-right")}>
                        <MaisAcoes de={nomeDoDocumento(d)} acoes={acoesDe(d)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-borda px-4 py-2">
            <span className="text-leitura text-apoio">
              {total === 1 ? "1 documento" : `${total} documentos`}
            </span>
            {haMais && (
              <Botao
                variante="secundario"
                carregando={buscando}
                onClick={mostrarMais}
                className="ml-auto"
              >
                Mostrar mais
              </Botao>
            )}
          </div>
        </div>
      )}
      <AvisoDeErro mensagem={falha} />

      {documento &&
        (documento.gerir && documento.situacao !== "arquivado" ? (
          <JanelaDoDocumento
            aberta={{ o: "editar", id: documento.id, foco: janela.foco }}
            documento={documento}
            ondeGerir={ondeGerir}
            hoje={hoje}
            aoFechar={janela.fechar}
          />
        ) : (
          <JanelaDeLeitura
            documento={documento}
            hoje={hoje}
            foco={janela.foco}
            aoFechar={janela.fechar}
          />
        ))}
      {renovar && (
        <JanelaDoDocumento
          aberta={{ o: "registrar", foco: renovar.foco, substitui: renovar.de }}
          documento={achar(renovar.de.id)}
          ondeGerir={ondeGerir}
          hoje={hoje}
          aoFechar={() => setRenovar(undefined)}
        />
      )}
      {desligar && (
        <DesligarDocumento
          documento={(() => {
            const d = achar(desligar.de.id) ?? desligar.de;
            return { id: d.id, versao: d.versao, nome: nomeDoDocumento(d) };
          })()}
          sumiu={!achar(desligar.de.id)?.processo}
          foco={desligar.foco}
          aoFechar={() => setDesligar(undefined)}
        />
      )}
    </div>
  );
}
