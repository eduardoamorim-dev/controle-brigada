"use client";

import {
  Archive,
  CircleCheck,
  ClipboardCheck,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  cumprirExigencia,
  type EstadoDaRegularizacao,
} from "@/modulos/regularizacao/acoes";
import type { DoPredio } from "@/modulos/regularizacao/do-predio";
import type { ExigenciaNaLista } from "@/modulos/regularizacao/exigencias";
import {
  CHAVES_DAS_VISTORIAS,
  SITUACOES_ABERTAS,
  SITUACOES_DO_PROCESSO,
  TIPOS_DE_PROCESSO,
} from "@/modulos/regularizacao/regras";
import type { VistoriaNaLista } from "@/modulos/regularizacao/vistorias";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { useDuasFormas } from "@/ui/use-estreito";
import { useEnvio } from "../../use-envio";
import { dataCurta, TRACO } from "../situacao";
import {
  ConfirmarArquivo as ArquivarExigencia,
  JanelaDaExigencia,
  SituacaoDaExigencia,
} from "./exigencias";
import {
  ConfirmarArquivo as ArquivarVistoria,
  JanelaDaVistoria,
  nomeDa,
  SituacaoDaVistoria,
} from "./vistorias";

// As abas Exigências e Vistorias da ficha: uma tabela com os itens de todos os
// processos do prédio, agrupados por processo. Os formulários são os mesmos da
// janela do processo. A lista vem do servidor: depois de gravar, relê a página.

type Grupo<Item> = DoPredio<Item>["grupos"][number];
type Item = ExigenciaNaLista | VistoriaNaLista;
type Janela = {
  o: "novo" | "editar" | "arquivar";
  processo: string;
  item?: string;
  foco: HTMLElement | null;
};

const daExigencia = (x: Item): x is ExigenciaNaLista => "texto" in x;

export function PorProcesso({
  o,
  dados,
  predio,
  hoje,
}: {
  o: "exigencias" | "vistorias";
  dados: DoPredio<ExigenciaNaLista> | DoPredio<VistoriaNaLista>;
  predio: string;
  hoje: Data;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { celular, mesa, soNoCelular, soNaMesa } = useDuasFormas();
  const reler = () => router.refresh();
  const [janela, setJanela] = useState<Janela>();
  // Como o item era quando a pessoa pediu: a janela não some com a linha.
  const [pedido, setPedido] = useState<Item>();
  const fechar = () => setJanela(undefined);

  const marcar = useEnvio<EstadoDaRegularizacao>(
    cumprirExigencia,
    (r) => {
      if (r.aviso) recado(r.aviso);
      reler();
    },
    (r) => {
      if (r.recusa) reler();
    },
  );

  const exigencias = o === "exigencias";
  const todos = dados.grupos as Grupo<Item>[];
  const emAberto = (g: Grupo<Item>) =>
    !g.processo.arquivado && SITUACOES_ABERTAS.includes(g.processo.situacao);
  const podeAgir = (g: Grupo<Item>) => dados.gerir && !g.processo.arquivado;
  // Sem item e sem o que registrar, o processo não entra.
  const grupos = todos.filter(
    (g) => g.itens.length > 0 || (dados.gerir && emAberto(g)),
  );
  const temAcoes = grupos.some((g) => podeAgir(g) && g.itens.length > 0);
  const colunas = (exigencias ? 3 : 4) + (temAcoes ? 1 : 0);

  const nome = (g: Grupo<Item>) => TIPOS_DE_PROCESSO[g.processo.tipo];
  const titulo = (g: Grupo<Item>) =>
    [
      nome(g),
      g.processo.protocolo && `Protocolo ${g.processo.protocolo}`,
      g.processo.arquivado
        ? "Arquivado"
        : SITUACOES_DO_PROCESSO[g.processo.situacao],
    ]
      .filter(Boolean)
      .join(" · ");
  const rotulo = (x: Item) => (daExigencia(x) ? x.texto : nomeDa(x));

  const pedir = (j: Janela, item?: Item) => {
    marcar.limpar();
    setPedido(item);
    setJanela(j);
  };

  const acoesDe = (g: Grupo<Item>, x: Item): Acao[] => {
    if (!podeAgir(g)) return [];
    const em = { processo: g.processo.id, item: x.id };
    const acoes: (Acao | false)[] = [
      daExigencia(x) && {
        rotulo: x.cumpridaEm ? "Reabrir" : "Marcar cumprida",
        icone: x.cumpridaEm ? RotateCcw : CircleCheck,
        fazer: () => {
          const f = new FormData();
          f.set("id", x.id);
          f.set("versao", String(x.versao));
          f.set("cumprida", x.cumpridaEm ? "nao" : "sim");
          marcar.enviar(f);
        },
      },
      {
        // Passou o dia e falta o resultado: é o que há para fazer.
        rotulo:
          daExigencia(x) || x.resultado || x.data > hoje
            ? "Editar"
            : "Anotar resultado",
        icone: daExigencia(x) ? Pencil : ClipboardCheck,
        fazer: (foco) => pedir({ o: "editar", ...em, foco }, x),
      },
      {
        rotulo: "Arquivar",
        icone: Archive,
        fazer: (foco) => pedir({ o: "arquivar", ...em, foco }, x),
      },
    ];
    return acoes.filter((a) => a !== false);
  };

  const cabecaDoGrupo = (g: Grupo<Item>) => (
    <div className="flex min-h-fileira flex-wrap items-center gap-x-3 gap-y-1 bg-recuado py-1 pr-2 pl-4">
      <span className="min-w-0 font-medium wrap-anywhere">{titulo(g)}</span>
      {podeAgir(g) && emAberto(g) && (
        <Botao
          variante="discreto"
          className="ml-auto"
          aria-label={`${exigencias ? "Registrar exigência" : "Marcar vistoria"}: ${nome(g)}`}
          onClick={(e) =>
            pedir({
              o: "novo",
              processo: g.processo.id,
              foco: e.currentTarget,
            })
          }
        >
          <Plus aria-hidden="true" />
          {exigencias ? "Registrar exigência" : "Marcar vistoria"}
        </Botao>
      )}
    </div>
  );
  const vazio = exigencias
    ? "Nenhuma exigência registrada."
    : "Nenhuma vistoria marcada.";

  // O da lista de agora; sem ele, o item saiu dela.
  const grupo = janela && todos.find((g) => g.processo.id === janela.processo);
  const atual = grupo?.itens.find((x) => x.id === janela?.item);
  const item = atual ?? pedido;
  const doProcesso = grupo ? `${nome(grupo)}, ${predio}` : predio;

  return (
    <div className="flex flex-col gap-4">
      <AvisoDeErro
        mensagem={
          marcar.estado.recusa === "versao"
            ? "Isto mudou antes do seu toque. Já lemos de novo: confira e tente outra vez."
            : marcar.recusa
        }
        resposta={marcar.estado}
      />
      {grupos.length === 0 ? (
        <p className="text-apoio">
          {vazio}
          {dados.gerir && " Elas entram num processo em andamento."}
        </p>
      ) : (
        <div
          data-moldura-da-lista
          className="overflow-hidden rounded-cartao border border-borda bg-tela"
        >
          {celular &&
            grupos.map((g) => (
              <section
                key={g.processo.id}
                aria-label={titulo(g)}
                // `last-of-type`: até a página responder a tabela vem depois
                // das seções, e a última continua sem borda.
                className={cn(
                  "border-b border-borda last-of-type:border-b-0",
                  soNoCelular,
                )}
              >
                {cabecaDoGrupo(g)}
                {g.itens.length === 0 ? (
                  <p className="px-4 py-3 text-apoio">{vazio}</p>
                ) : (
                  <ul>
                    {g.itens.map((x) => (
                      <li
                        key={x.id}
                        className="flex items-center border-t border-borda pr-1"
                      >
                        <div className="grid min-w-0 flex-1 justify-items-start gap-1 px-4 py-2 wrap-anywhere">
                          <span className="font-medium whitespace-pre-wrap">
                            {rotulo(x)}
                          </span>
                          {daExigencia(x) ? (
                            <SituacaoDaExigencia
                              x={x}
                              hoje={hoje}
                              emAberto={emAberto(g)}
                            />
                          ) : (
                            <>
                              <SituacaoDaVistoria
                                x={x}
                                hoje={hoje}
                                emAberto={emAberto(g)}
                              />
                              {x.observacao && (
                                <span className="text-leitura whitespace-pre-wrap text-apoio">
                                  {x.observacao}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                        {podeAgir(g) && (
                          <MaisAcoes de={rotulo(x)} acoes={acoesDe(g, x)} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          {mesa && (
            <table className={cn(TABELA, soNaMesa)}>
              <caption className="sr-only">
                {exigencias ? "Exigências" : "Vistorias"}, por processo
              </caption>
              <thead>
                <tr>
                  {exigencias ? (
                    <>
                      <th className={TH}>Exigência</th>
                      <th className={cn(TH, "w-32")}>Prazo</th>
                      <th className={cn(TH, "w-64")}>Situação</th>
                    </>
                  ) : (
                    <>
                      <th className={cn(TH, "w-40")}>Tipo</th>
                      <th className={cn(TH, "w-32")}>Data</th>
                      <th className={cn(TH, "w-48")}>Resultado</th>
                      <th className={TH}>Observação</th>
                    </>
                  )}
                  {temAcoes && (
                    <th className={cn(TH, "w-14 px-1")}>
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              {grupos.map((g) => (
                <tbody key={g.processo.id}>
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={colunas}
                      className="border-b border-borda p-0 text-left font-normal"
                    >
                      {cabecaDoGrupo(g)}
                    </th>
                  </tr>
                  {g.itens.length === 0 && (
                    <tr>
                      <td
                        colSpan={colunas}
                        className="border-b border-borda px-4 py-3 text-apoio"
                      >
                        {vazio}
                      </td>
                    </tr>
                  )}
                  {g.itens.map((x) => (
                    <Fragment key={x.id}>
                      <tr className={TR}>
                        {daExigencia(x) ? (
                          <>
                            <td
                              className={cn(
                                TD,
                                "py-2 whitespace-pre-wrap wrap-anywhere",
                              )}
                            >
                              {x.texto}
                            </td>
                            <td className={cn(TD, "tabular-nums")}>
                              {x.prazo ? dataCurta(x.prazo) : "Sem prazo"}
                            </td>
                            <td className={TD}>
                              <SituacaoDaExigencia
                                x={x}
                                hoje={hoje}
                                emAberto={emAberto(g)}
                              />
                            </td>
                          </>
                        ) : (
                          <>
                            <td className={TD}>
                              {CHAVES_DAS_VISTORIAS[x.tipo]}
                            </td>
                            <td className={cn(TD, "tabular-nums")}>
                              {dataCurta(x.data)}
                            </td>
                            <td className={TD}>
                              <SituacaoDaVistoria
                                x={x}
                                hoje={hoje}
                                emAberto={emAberto(g)}
                              />
                            </td>
                            <td
                              className={cn(
                                TD,
                                "py-2 whitespace-pre-wrap text-apoio wrap-anywhere",
                              )}
                            >
                              {x.observacao ?? TRACO}
                            </td>
                          </>
                        )}
                        {temAcoes && (
                          <td className={cn(TD, "px-1 text-right")}>
                            {podeAgir(g) && (
                              <MaisAcoes de={rotulo(x)} acoes={acoesDe(g, x)} />
                            )}
                          </td>
                        )}
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              ))}
            </table>
          )}
        </div>
      )}

      {janela && janela.o !== "arquivar" && exigencias && (
        <JanelaDaExigencia
          processoId={janela.processo}
          processo={doProcesso}
          editando={
            janela.o === "editar" ? (pedido as ExigenciaNaLista) : undefined
          }
          item={atual as ExigenciaNaLista | undefined}
          foco={janela.foco}
          aoMudar={reler}
          aoFechar={fechar}
        />
      )}
      {janela && janela.o !== "arquivar" && !exigencias && (
        <JanelaDaVistoria
          processoId={janela.processo}
          processo={doProcesso}
          editando={
            janela.o === "editar" ? (pedido as VistoriaNaLista) : undefined
          }
          item={atual as VistoriaNaLista | undefined}
          hoje={hoje}
          foco={janela.foco}
          aoMudar={reler}
          aoFechar={fechar}
        />
      )}
      {janela?.o === "arquivar" &&
        item &&
        (daExigencia(item) ? (
          <ArquivarExigencia
            item={item}
            sumiu={!atual}
            foco={janela.foco}
            aoMudar={reler}
            aoFechar={fechar}
          />
        ) : (
          <ArquivarVistoria
            item={item}
            sumiu={!atual}
            foco={janela.foco}
            aoMudar={reler}
            aoFechar={fechar}
          />
        ))}
    </div>
  );
}
