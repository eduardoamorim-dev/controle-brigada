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
  type ReactNode,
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
import { enderecoDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TH, TR } from "@/ui/bloco";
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

// A frase do registro e o nome de quem fez quebram a linha em vez de cortar.
// Não partem do `TD` do molde, que fixa a altura e proíbe a quebra.
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

export function Auditoria({
  titulo,
  faixa,
  inicial,
  filtros,
  acoes,
  hoje,
  nomeDaArea,
  podeExportar,
  abre,
}: {
  /** "Configurações", ou "Auditoria" para quem só vê esta aba. */
  titulo: string;
  /** As abas de Configurações, que o servidor monta. */
  faixa: ReactNode;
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
    // O registro está duas vezes na página (tabela e lista do celular):
    // o foco vai ao que está à vista.
    [
      ...(lista.current?.querySelectorAll<HTMLElement>(
        `[data-registro="${focar}"]`,
      ) ?? []),
    ]
      .find((e) => e.offsetParent !== null)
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
        titulo={titulo}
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
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        {faixa}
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
                href={enderecoDeConfiguracoes({ aba: "auditoria" })}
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
                href={enderecoDeConfiguracoes({
                  aba: "auditoria",
                  filtros: { periodo: "tudo" },
                })}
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
          <div
            ref={lista}
            className="overflow-hidden rounded-cartao border border-borda bg-tela text-leitura"
          >
            {/* Computador e tablet: uma tabela só, com uma linha de grupo por
                dia. As cinco colunas cabem na lista mais estreita, e nenhuma
                some. */}
            <table className={`${TABELA} max-md:hidden`}>
              <thead>
                <tr>
                  <th scope="col" className={`${TH} w-20`}>
                    Hora
                  </th>
                  <th scope="col" className={`${TH} w-44`}>
                    Quem
                  </th>
                  <th scope="col" className={TH}>
                    O que aconteceu
                  </th>
                  <th scope="col" className={`${TH} w-40`}>
                    Área
                  </th>
                  <th scope="col" className={`${TH} w-12`}>
                    <span className="sr-only">Detalhes</span>
                  </th>
                </tr>
              </thead>
              {[...dias].map(([dia, doDia]) => (
                <tbody key={dia}>
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={5}
                      className="h-fileira border-b border-borda bg-recuado px-4 text-left align-middle font-semibold"
                    >
                      {tituloDoDia(dia, hoje)}
                    </th>
                  </tr>
                  {doDia.map((i) => (
                    <tr
                      key={i.id}
                      className={`${TR} cursor-pointer`}
                      onClick={(e) => {
                        // O clique no próprio botão já abre.
                        if ((e.target as HTMLElement).closest("button")) return;
                        setAberto(i);
                      }}
                    >
                      <td className={`${CELULA} tabular-nums`}>
                        {horaDe(i.quando)}
                      </td>
                      <td className={CELULA}>{quemFez(i.autor)}</td>
                      <td className={CELULA}>
                        <button
                          type="button"
                          data-registro={i.id}
                          onClick={() => setAberto(i)}
                          className="block w-full text-left font-medium wrap-anywhere"
                        >
                          {fraseDoRegistro(i.acao, i.campos)}
                          <span className="sr-only">. Ver detalhes</span>
                        </button>
                      </td>
                      <td className={`${CELULA} text-apoio`}>{area(i.area)}</td>
                      <td className={`${CELULA} px-2`}>
                        <ChevronRight
                          className="mx-auto size-4 text-apoio"
                          aria-hidden="true"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
            {/* Celular: duas linhas por registro (a frase; hora, quem e
                área), sob o título do dia. */}
            <div className="md:hidden">
              {[...dias].map(([dia, doDia]) => (
                <section key={dia} aria-labelledby={`dia-${dia}`}>
                  <h2
                    id={`dia-${dia}`}
                    className="flex min-h-fileira items-center border-b border-borda bg-recuado px-4 font-semibold"
                  >
                    {tituloDoDia(dia, hoje)}
                  </h2>
                  <ul>
                    {doDia.map((i) => (
                      <li key={i.id} className="border-b border-borda">
                        <button
                          type="button"
                          data-registro={i.id}
                          onClick={() => setAberto(i)}
                          className="relative block min-h-12 w-full py-2 pr-10 pl-4 text-left wrap-anywhere transition-colors duration-150 hover:bg-recuado focus-visible:-outline-offset-2"
                        >
                          <span className="block font-medium">
                            {fraseDoRegistro(i.acao, i.campos)}
                          </span>
                          <span className="block text-apoio">
                            <span className="sr-only">. </span>
                            <span className="tabular-nums">
                              {horaDe(i.quando)}
                            </span>
                            {" · "}
                            {quemFez(i.autor)}
                            {" · "}
                            {area(i.area)}
                          </span>
                          <span className="sr-only">. Ver detalhes</span>
                          <ChevronRight
                            className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-apoio"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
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
