"use client";

import {
  Archive,
  ArchiveRestore,
  CalendarOff,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Replace,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type Data, diasEntre } from "@/modulos/equipamentos/regras";
import {
  arquivarDocumento,
  type EstadoDaRegularizacao,
  listarMaisDocumentos,
  reativarDocumento,
} from "@/modulos/regularizacao/acoes";
import type {
  DocumentoNaLista,
  listarDocumentos,
} from "@/modulos/regularizacao/consulta";
import {
  CHAVES_DOS_TIPOS,
  nomeDoDocumento,
  SITUACOES,
  type SituacaoDoDocumento,
  TIPOS_DE_DOCUMENTO,
} from "@/modulos/regularizacao/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import { ItemDoMenu, Menu } from "@/ui/menu";
import { useRecado } from "@/ui/recado";
import { semCair } from "../../(acesso)/sem-rede";
import { EtiquetaDePrazo } from "../equipamentos/etiqueta-de-prazo";
import { dataPorExtenso, textoDoPrazo } from "../equipamentos/textos";
import { FiltrosNoEndereco } from "../rondas/filtros";
import { useEnvio } from "../use-envio";
import { SituacaoDoAvcb } from "./avcb";
import { type Aberta, JanelaDoDocumento } from "./janela";
import { Processos } from "./processos";

type Lista = Awaited<ReturnType<typeof listarDocumentos>>;

const NOME_DA_SITUACAO: Record<SituacaoDoDocumento, string> = {
  vencido: "Vencidos",
  breve: "Vencem em breve",
  em_dia: "Em dia",
  sem_vencimento: "Sem vencimento",
  substituido: "Substituídos",
  arquivado: "Arquivados",
};

/** Em vigor: nem arquivado nem substituído. Só destes se faz a renovação. */
const emVigor = (d: DocumentoNaLista) =>
  d.situacao !== "arquivado" && d.situacao !== "substituido";

function Situacao({ d, hoje }: { d: DocumentoNaLista; hoje: Data }) {
  switch (d.situacao) {
    case "vencido":
    case "breve":
      return (
        <EtiquetaDePrazo situacao={d.situacao}>
          {textoDoPrazo(
            d.situacao,
            d.venceEm ? diasEntre(hoje, d.venceEm) : null,
          )}
        </EtiquetaDePrazo>
      );
    case "em_dia":
      return <EtiquetaDePrazo situacao="em_dia">Em dia</EtiquetaDePrazo>;
    case "sem_vencimento":
      return (
        <Etiqueta tom="neutra" icone={CalendarOff}>
          Sem vencimento
        </Etiqueta>
      );
    case "substituido":
      return (
        <Etiqueta tom="neutra" icone={Replace}>
          Substituído
        </Etiqueta>
      );
    case "arquivado":
      return (
        <Etiqueta tom="neutra" icone={Archive}>
          Arquivado
        </Etiqueta>
      );
  }
}

export function Documentos({
  itens,
  total,
  temMais,
  edificacoes,
  filtros,
  hoje,
  processos,
}: Lista & {
  processos: Omit<
    Parameters<typeof Processos>[0],
    "ondeGerir" | "variasUnidades" | "hoje" | "aoAgir"
  >;
  filtros: { edificacaoId: string; tipo: string; situacao: string };
  hoje: Data;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [janela, setJanela] = useState<Aberta>();
  // As páginas seguintes. A lista veio de novo do servidor: recomeça.
  const [mais, setMais] = useState<{
    de: DocumentoNaLista[];
    itens: DocumentoNaLista[];
    temMais: boolean;
    /** A última página buscada; a primeira (0) veio com a página. */
    pagina: number;
  }>({ de: itens, itens: [], temMais, pagina: 0 });
  if (mais.de !== itens) {
    setMais({ de: itens, itens: [], temMais, pagina: 0 });
  }
  const [buscando, setBuscando] = useState(false);
  // O botão desabilitado só vale depois do redesenho: dois cliques no mesmo
  // instante passariam. A trava é na hora, e a página seguinte só entra uma vez.
  const buscandoMais = useRef(false);
  const [falhaDeMais, setFalhaDeMais] = useState<string>();
  const todos = [...itens, ...mais.itens];

  // Arquivar, reativar e renovar tiram a linha da lista, e o botão que tinha
  // o foco some com ela: o foco vai para o começo do conteúdo, e não se perde.
  const conteudo = useRef<HTMLDivElement>(null);
  // Só depois de a pessoa agir: ao abrir a página o foco fica onde o navegador
  // o pôs, no começo, antes do cabeçalho e do menu.
  const agiu = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: confere a cada lista nova e ao fechar a janela.
  useEffect(() => {
    if (janela) agiu.current = true;
    else if (agiu.current && document.activeElement === document.body) {
      conteudo.current?.focus();
    }
  }, [itens, janela]);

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
      // Mudou ou saiu do alcance: a lista nova mostra como ficou.
      if (r.recusa === "versao" || r.recusa === "indisponivel") {
        router.refresh();
      }
    },
  );
  const mudarSituacao = (d: DocumentoNaLista, o: "arquivar" | "reativar") => {
    const dados = new FormData();
    dados.set("id", d.id);
    dados.set("versao", String(d.versao));
    dados.set("o", o);
    agiu.current = true;
    situacao.enviar(dados);
  };

  const ondeGerir = edificacoes.filter((e) => e.gerir && !e.arquivada);
  const variasUnidades = new Set(edificacoes.map((e) => e.unidadeId)).size > 1;
  const predio = (e: { unidade: string; edificacao?: string; nome?: string }) =>
    [variasUnidades && e.unidade, e.edificacao ?? e.nome]
      .filter(Boolean)
      .join(" › ");
  const comFiltro = Boolean(
    filtros.edificacaoId || filtros.tipo || filtros.situacao,
  );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Regularização"
        primario={
          ondeGerir.length > 0
            ? {
                rotulo: "Registrar documento",
                icone: <Plus aria-hidden="true" />,
                cria: true,
                fazer: (foco) =>
                  setJanela({
                    o: "registrar",
                    foco,
                    // Com o filtro num prédio em que a pessoa cuida, já vem ele.
                    edificacaoId: ondeGerir.some(
                      (e) => e.id === filtros.edificacaoId,
                    )
                      ? filtros.edificacaoId
                      : undefined,
                  }),
              }
            : undefined
        }
      />
      <div
        ref={conteudo}
        data-conteudo
        tabIndex={-1}
        className="mt-secao grid grid-cols-1 gap-secao outline-none"
      >
        <FiltrosNoEndereco
          largura="md:max-w-[52rem]"
          filtros={[
            {
              nome: "edificacaoId",
              rotulo: "Prédio",
              valor: filtros.edificacaoId,
              opcoes: [
                { valor: "", rotulo: "Todos" },
                ...edificacoes.map((e) => ({
                  valor: e.id,
                  rotulo: predio(e) + (e.arquivada ? " (arquivado)" : ""),
                })),
              ],
            },
            {
              nome: "tipo",
              rotulo: "Tipo",
              valor: filtros.tipo,
              opcoes: [
                { valor: "", rotulo: "Todos" },
                ...CHAVES_DOS_TIPOS.map((t) => ({
                  valor: t,
                  rotulo: TIPOS_DE_DOCUMENTO[t],
                })),
              ],
            },
            {
              nome: "situacao",
              rotulo: "Situação",
              valor: filtros.situacao,
              opcoes: [
                { valor: "", rotulo: "Em vigor" },
                ...SITUACOES.map((s) => ({
                  valor: s,
                  rotulo: NOME_DA_SITUACAO[s],
                })),
                { valor: "todos", rotulo: "Todos, com os antigos" },
              ],
            },
          ]}
        />
        <SituacaoDoAvcb
          predios={edificacoes
            .filter(
              (e) =>
                !e.arquivada &&
                (!filtros.edificacaoId || e.id === filtros.edificacaoId),
            )
            .map((e) => ({ ...e, nome: predio(e) }))}
          umSo={Boolean(filtros.edificacaoId)}
          aoRegistrar={(edificacaoId, foco) =>
            setJanela({ o: "registrar", foco, edificacaoId })
          }
          aoAgir={() => {
            agiu.current = true;
          }}
        />
        <Processos
          {...processos}
          ondeGerir={ondeGerir.map((e) => ({ id: e.id, nome: predio(e) }))}
          variasUnidades={variasUnidades}
          hoje={hoje}
          aoAgir={() => {
            agiu.current = true;
          }}
        />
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
          <section aria-label="Documentos" className="grid grid-cols-1 gap-3">
            <p className="text-corpo text-texto-suave">
              {total === 1 ? "1 documento" : `${total} documentos`}
            </p>
            <ul className="divide-y divide-linha border-y border-linha">
              {todos.map((d) => {
                const nome = nomeDoDocumento(d);
                return (
                  <li
                    key={d.id}
                    data-documento={d.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-4 wrap-anywhere md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:gap-x-6"
                  >
                    <div className="min-w-0">
                      <h2 className="text-subtitulo">{nome}</h2>
                      {d.orgao && <p className="text-corpo">{d.orgao}</p>}
                      {d.observacao && (
                        <p className="text-corpo text-texto-suave whitespace-pre-line">
                          {d.observacao}
                        </p>
                      )}
                    </div>
                    <div className="max-md:order-last max-md:col-span-2 md:contents">
                      <p className="text-corpo text-texto-suave">{predio(d)}</p>
                      <div className="flex flex-col items-start gap-1 max-md:mt-2">
                        <Situacao d={d} hoje={hoje} />
                        <p className="text-corpo">
                          {[
                            d.emitidoEm &&
                              `Emitido em ${dataPorExtenso(d.emitidoEm)}`,
                            d.venceEm &&
                              `Vence em ${dataPorExtenso(d.venceEm)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {d.substituidoPor && (
                          <p className="text-corpo text-texto-suave">
                            Substituído por {d.substituidoPor.nome}
                          </p>
                        )}
                      </div>
                    </div>
                    {d.gerir ? (
                      <Menu
                        gatilho={
                          <Botao
                            variante="secundario"
                            aria-label={`Mais ações de ${nome}`}
                            disabled={situacao.enviando}
                          >
                            Ações
                          </Botao>
                        }
                      >
                        {d.situacao !== "arquivado" && (
                          <ItemDoMenu
                            onSelect={() =>
                              setJanela({
                                o: "editar",
                                id: d.id,
                                foco: gatilhoDe(d.id),
                              })
                            }
                          >
                            <Pencil
                              className="size-5 shrink-0"
                              aria-hidden="true"
                            />
                            Editar
                          </ItemDoMenu>
                        )}
                        {emVigor(d) && (
                          <ItemDoMenu
                            onSelect={() =>
                              setJanela({
                                o: "registrar",
                                foco: gatilhoDe(d.id),
                                substitui: d,
                              })
                            }
                          >
                            <RefreshCw
                              className="size-5 shrink-0"
                              aria-hidden="true"
                            />
                            Renovar
                          </ItemDoMenu>
                        )}
                        {d.situacao === "arquivado" ? (
                          <ItemDoMenu
                            onSelect={() => mudarSituacao(d, "reativar")}
                          >
                            <ArchiveRestore
                              className="size-5 shrink-0"
                              aria-hidden="true"
                            />
                            Reativar
                          </ItemDoMenu>
                        ) : (
                          <ItemDoMenu
                            onSelect={() => mudarSituacao(d, "arquivar")}
                          >
                            <Archive
                              className="size-5 shrink-0"
                              aria-hidden="true"
                            />
                            Arquivar
                          </ItemDoMenu>
                        )}
                      </Menu>
                    ) : (
                      <span />
                    )}
                  </li>
                );
              })}
            </ul>
            {mais.temMais && (
              <div className="grid justify-items-start gap-2">
                <AvisoDeErro mensagem={falhaDeMais} />
                <Botao
                  variante="secundario"
                  carregando={buscando}
                  onClick={async () => {
                    if (buscandoMais.current) return;
                    buscandoMais.current = true;
                    setBuscando(true);
                    setFalhaDeMais(undefined);
                    const pagina = mais.pagina + 1;
                    const r = await semCair<{
                      erro?: string;
                      itens?: DocumentoNaLista[];
                      temMais?: boolean;
                    }>(() =>
                      listarMaisDocumentos({ ...filtros, pagina }),
                    ).finally(() => {
                      buscandoMais.current = false;
                    });
                    setBuscando(false);
                    if (!r.itens) {
                      return setFalhaDeMais(
                        r.erro ?? "Não foi possível mostrar mais.",
                      );
                    }
                    const vieram = r.itens;
                    // Contra o que a lista tem na hora de juntar, e não na
                    // hora do clique: nenhuma linha entra duas vezes.
                    setMais((m) => {
                      const vistos = new Set(
                        [...m.de, ...m.itens].map((d) => d.id),
                      );
                      return {
                        de: m.de,
                        itens: [
                          ...m.itens,
                          ...vieram.filter((d) => !vistos.has(d.id)),
                        ],
                        temMais: Boolean(r.temMais),
                        pagina: Math.max(m.pagina, pagina),
                      };
                    });
                  }}
                >
                  Mostrar mais
                </Botao>
              </div>
            )}
          </section>
        )}
      </div>
      {janela && (
        <JanelaDoDocumento
          aberta={janela}
          documento={todos.find(
            (d) =>
              d.id ===
              (janela.o === "editar" ? janela.id : janela.substitui?.id),
          )}
          ondeGerir={ondeGerir.map((e) => ({ id: e.id, nome: predio(e) }))}
          hoje={hoje}
          aoFechar={() => setJanela(undefined)}
        />
      )}
    </>
  );
}

/** O botão "Ações" da linha: o foco volta a ele quando a janela fecha. */
const gatilhoDe = (id: string) =>
  document.querySelector<HTMLElement>(
    `[data-documento="${id}"] button[aria-haspopup=menu]`,
  );
