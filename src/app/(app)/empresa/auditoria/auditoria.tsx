"use client";

import {
  ChevronRight,
  ScrollText,
  SearchX,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { buscarAuditoria } from "@/modulos/auditoria/acoes";
import type {
  FiltrosDeAuditoria,
  LinhaDeAuditoria,
} from "@/modulos/auditoria/catalogo";
import type { listarAuditoria } from "@/modulos/auditoria/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { type Abre, Detalhes } from "./detalhes";
import { Exportar } from "./exportar";
import { Filtros } from "./filtros";
import { fraseDoRegistro } from "./frases";
import {
  nomeDaArea as area,
  diaDe,
  horaDe,
  periodoEmTexto,
  quemFez,
  tituloDoDia,
} from "./textos";

type Dados = Awaited<ReturnType<typeof listarAuditoria>>;

/** O que a pessoa fez depois que a lista chegou: buscar e carregar mais. */
type Daqui = {
  chave: string;
  busca: string;
  /** "Buscar desde o começo": vale só para a busca, sem mexer no endereço. */
  tudo: boolean;
  itens: LinhaDeAuditoria[];
  proximo: string | null;
};

const CPF = /^\d{11}$/;

export function Auditoria({
  inicial,
  filtros,
  acoes,
  hoje,
  nomeDaArea,
  podeExportar,
  abre,
}: {
  inicial: Dados;
  filtros: FiltrosDeAuditoria;
  acoes: string[];
  hoje: string;
  nomeDaArea?: string;
  podeExportar: boolean;
  abre: Abre;
}) {
  // Mudou o filtro, o que foi buscado e carregado deixa de valer.
  const chave = JSON.stringify(filtros);
  const [guardado, setGuardado] = useState<Daqui>();
  const daqui = guardado?.chave === chave ? guardado : undefined;
  const itens = daqui?.itens ?? inicial.itens;
  const proximo = daqui ? daqui.proximo : inicial.proximo;
  const busca = daqui?.busca ?? "";
  const tudo = daqui?.tudo ?? false;

  const [buscando, iniciarBusca] = useTransition();
  const [carregando, iniciarMais] = useTransition();
  const [erroDaBusca, setErroDaBusca] = useState<{
    texto: string;
    vez: number;
  }>();
  const [erroDeMais, setErroDeMais] = useState<{
    texto: string;
    vez: number;
  }>();
  const [anuncio, setAnuncio] = useState("");
  const [focar, setFocar] = useState<string>();
  const [aberto, setAberto] = useState<LinhaDeAuditoria>();
  const [filtrar, setFiltrar] = useState(false);
  // "Escolher datas" ainda sem Aplicar vale só para os filtros em que abriu.
  const [datasEm, setDatasEm] = useState<string>();
  const fecharDatas = () => setDatasEm(undefined);
  const painel = useId();
  const lista = useRef<HTMLDivElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const router = useRouter();
  // Só a resposta do último pedido vale.
  const pedido = useRef(0);

  useEffect(() => {
    if (!focar) return;
    lista.current
      ?.querySelector<HTMLElement>(`[data-registro="${focar}"]`)
      ?.focus();
    setFocar(undefined);
  }, [focar]);

  const recusar = (onde: typeof setErroDaBusca, texto: string) =>
    onde((antes) => ({ texto, vez: (antes?.vez ?? 0) + 1 }));

  const pedir = (texto: string, desdeOComeco: boolean, cursor?: string) =>
    buscarAuditoria({
      ...filtros,
      ...(desdeOComeco && { periodo: "tudo", de: undefined, ate: undefined }),
      busca: texto || undefined,
      cursor,
    });

  const limparBusca = () => {
    pedido.current++;
    formulario.current?.reset();
    setErroDaBusca(undefined);
    setGuardado(undefined);
  };

  const buscar = (texto: string, desdeOComeco: boolean) => {
    setErroDeMais(undefined);
    setAnuncio("");
    if (!texto) return limparBusca();
    // Nem sai do aparelho.
    if (CPF.test(texto.replace(/[.\-\s]/g, ""))) {
      recusar(setErroDaBusca, "A busca não usa CPF. Escreva o nome da pessoa.");
      return;
    }
    setErroDaBusca(undefined);
    const este = ++pedido.current;
    iniciarBusca(async () => {
      try {
        const r = await pedir(texto, desdeOComeco);
        if (este !== pedido.current) return;
        if ("erro" in r) return recusar(setErroDaBusca, r.erro);
        // A pessoa do filtro saiu: o que a tela mostra ficou velho.
        if (r.pessoaIgnorada) return router.refresh();
        setGuardado({
          chave,
          busca: texto,
          tudo: desdeOComeco,
          itens: r.itens,
          proximo: r.proximo,
        });
        setAnuncio(
          r.itens.length === 0
            ? "Nada encontrado"
            : `${r.proximo ? "Mais de " : ""}${r.itens.length} ${r.itens.length === 1 ? "registro achado" : "registros achados"}`,
        );
      } catch (e) {
        unstable_rethrow(e);
        recusar(
          setErroDaBusca,
          "Não foi possível buscar. Confira a internet e tente de novo.",
        );
      }
    });
  };

  const mais = () => {
    if (!proximo) return;
    setErroDeMais(undefined);
    setAnuncio("");
    const este = ++pedido.current;
    iniciarMais(async () => {
      const falhou = () =>
        recusar(
          setErroDeMais,
          "Não foi possível carregar mais. Tente de novo.",
        );
      try {
        const r = await pedir(busca, tudo, proximo);
        if (este !== pedido.current) return;
        if ("erro" in r) return falhou();
        if (r.pessoaIgnorada) return router.refresh();
        setGuardado({
          chave,
          busca,
          tudo,
          itens: [...itens, ...r.itens],
          proximo: r.proximo,
        });
        setAnuncio(
          `Mais ${r.itens.length} ${r.itens.length === 1 ? "registro" : "registros"}`,
        );
        setFocar(r.itens[0]?.id);
      } catch (e) {
        unstable_rethrow(e);
        falhou();
      }
    });
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    buscar(String(new FormData(e.currentTarget).get("busca")).trim(), false);
  };

  const dias = Map.groupBy(itens, (i) => diaDe(i.quando));
  const periodo = tudo
    ? { periodo: "tudo", de: null, ate: inicial.periodo.ate }
    : inicial.periodo;
  const ativos = ["periodo", "pessoa", "area"].filter(
    (n) => filtros[n as keyof FiltrosDeAuditoria],
  ).length;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Auditoria"
        secundario={
          podeExportar && (
            <Exportar
              filtros={{
                ...filtros,
                ...(tudo && { periodo: "tudo", de: undefined, ate: undefined }),
                busca: busca || undefined,
              }}
              periodo={periodo}
              pessoa={
                filtros.pessoa === "sistema"
                  ? "Sistema"
                  : inicial.pessoas?.find((p) => p.id === filtros.pessoa)?.nome
              }
              area={nomeDaArea}
            />
          )
        }
      />
      <div className="mt-secao flex flex-col gap-secao">
        <div className="grid grid-cols-1 gap-3">
          {inicial.areasOcultas.length > 0 && (
            <p className="rounded-cartao bg-atencao-suave p-cartao text-corpo text-atencao">
              O seu cargo não inclui{" "}
              {new Intl.ListFormat("pt-BR").format(inicial.areasOcultas)}. Os
              registros dessas áreas não aparecem aqui.
            </p>
          )}
          <search>
            <form
              ref={formulario}
              key={chave}
              onSubmit={enviar}
              className="flex flex-wrap items-start gap-3 md:max-w-[35rem]"
            >
              <div className="min-w-0 flex-1">
                <Campo
                  rotulo="Código, número ou nome"
                  name="busca"
                  type="search"
                  enterKeyHint="search"
                  maxLength={80}
                  ajuda="Exemplos: EXT-014, 12, Carlos, 2º andar"
                />
              </div>
              <Botao
                type="submit"
                variante="secundario"
                tamanho="campo"
                carregando={buscando}
                className="mt-8"
              >
                Buscar
              </Botao>
            </form>
          </search>
          <AvisoDeErro
            mensagem={erroDaBusca?.texto}
            resposta={erroDaBusca?.vez}
          />
          {busca && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-corpo">Buscando {periodoEmTexto(periodo)}.</p>
              {periodo.periodo !== "tudo" && (
                <Botao
                  variante="discreto"
                  tamanho="grande"
                  onClick={() => buscar(busca, true)}
                >
                  Buscar desde o começo
                </Botao>
              )}
              <Botao variante="discreto" tamanho="grande" onClick={limparBusca}>
                Limpar busca
              </Botao>
            </div>
          )}
          <div className="md:hidden">
            <Botao
              variante="secundario"
              tamanho="grande"
              aria-expanded={filtrar}
              aria-controls={painel}
              onClick={() => setFiltrar((f) => !f)}
              className="w-full"
            >
              <SlidersHorizontal
                className="size-5 shrink-0"
                aria-hidden="true"
              />
              Filtrar{ativos > 0 ? ` (${ativos})` : ""}
            </Botao>
          </div>
          <div id={painel} className={filtrar ? "" : "max-md:hidden"}>
            <Filtros
              filtros={filtros}
              areas={inicial.areas}
              acoes={acoes}
              pessoas={inicial.pessoas}
              desdeOComeco={tudo}
              escolhendo={datasEm === chave}
              aoEscolherDatas={(abrir) => setDatasEm(abrir ? chave : undefined)}
              aoMudar={limparBusca}
            />
          </div>
        </div>

        <output className="sr-only">{anuncio}</output>

        {itens.length === 0 ? (
          busca ? (
            <EstadoVazio
              icone={SearchX}
              titulo="Nada encontrado"
              texto="Confira o que você escreveu, ou busque em um período maior."
            >
              <Botao
                variante="secundario"
                tamanho="grande"
                onClick={limparBusca}
              >
                Limpar busca
              </Botao>
            </EstadoVazio>
          ) : filtros.pessoa || filtros.area ? (
            <EstadoVazio
              icone={SearchX}
              titulo="Nenhum registro com estes filtros"
              texto="Mude ou tire os filtros."
            >
              <Link
                href="/empresa/auditoria"
                onNavigate={fecharDatas}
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
              icone={ScrollText}
              titulo="Nenhum registro neste período"
              texto="Escolha um período maior."
            >
              <Link
                href="/empresa/auditoria?periodo=tudo"
                onNavigate={fecharDatas}
                className={classesDoBotao({
                  variante: "secundario",
                  tamanho: "grande",
                })}
              >
                Ver desde o começo
              </Link>
            </EstadoVazio>
          )
        ) : (
          <div ref={lista} className="flex flex-col gap-secao">
            {[...dias].map(([dia, doDia]) => (
              <section
                key={dia}
                aria-labelledby={`dia-${dia}`}
                className="grid grid-cols-1 gap-3"
              >
                <h2 id={`dia-${dia}`} className="text-secao">
                  {tituloDoDia(dia, hoje)}
                </h2>
                <ul className="divide-y divide-linha overflow-hidden rounded-cartao border border-linha bg-painel shadow-cartao">
                  {doDia.map((i) => (
                    <li key={i.id}>
                      <button
                        type="button"
                        data-registro={i.id}
                        onClick={() => setAberto(i)}
                        className="relative grid min-h-12 w-full grid-cols-1 gap-1 px-cartao py-4 pr-12 text-left wrap-anywhere transition-colors duration-150 hover:bg-fundo-recuo focus-visible:-outline-offset-2 md:grid-cols-[4rem_minmax(0,1fr)_minmax(0,2.5fr)] md:gap-4"
                      >
                        <span className="text-corpo tabular-nums">
                          {horaDe(i.quando)}
                          <span className="sr-only">, </span>
                        </span>
                        <span className="text-corpo">
                          {quemFez(i.autor)}
                          <span className="sr-only">, </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-corpo font-medium">
                            {fraseDoRegistro(i.acao, i.campos)}
                          </span>
                          <span className="block text-corpo text-texto-suave">
                            <span className="sr-only">. </span>
                            {area(i.area)}
                          </span>
                          <span className="sr-only">. Ver detalhes</span>
                        </span>
                        <ChevronRight
                          className="absolute top-4 right-4 size-5 text-texto-suave"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {itens.length > 0 && (
          <div className="grid grid-cols-1 gap-3">
            {proximo ? (
              <Botao
                variante="secundario"
                tamanho="grande"
                carregando={carregando}
                onClick={mais}
                className="md:justify-self-start"
              >
                Mostrar mais antigos
              </Botao>
            ) : (
              <p className="text-corpo">
                Você chegou ao primeiro registro deste período.
              </p>
            )}
            <AvisoDeErro
              mensagem={erroDeMais?.texto}
              resposta={erroDeMais?.vez}
            />
          </div>
        )}
        <p className="text-corpo text-texto-suave">
          Entradas no sistema e consultas não ficam registradas aqui.
        </p>
      </div>

      <Detalhes
        linha={aberto}
        abre={abre}
        aoFechar={() => setAberto(undefined)}
      />
      <p className="mt-6 text-corpo text-texto-suave">
        Os registros não podem ser alterados nem apagados.
      </p>
    </>
  );
}
