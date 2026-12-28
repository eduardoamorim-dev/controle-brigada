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
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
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

// A frase do registro quebra a linha em vez de cortar: é o que a pessoa veio
// ler. Não parte do `TD` do molde, que proíbe a quebra. A altura mínima é a
// da fileira, como nas outras tabelas.
const CELULA =
  "h-fileira border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

// O campo da busca tem a aparência do `Campo` de src/ui. Não usa a peça
// porque ela não aceita um botão ao lado: aqui o campo e o Buscar são filhos
// da MESMA linha, e por isso têm sempre o mesmo topo e a mesma altura, em
// qualquer densidade e com qualquer tamanho de letra.
const CAMPO_DA_BUSCA =
  "min-h-comando w-0 min-w-0 flex-1 rounded-controle border border-borda-controle bg-tela px-3 text-leitura text-tinta transition-colors duration-150 hover:border-apoio";

// Quanto os filtros pedem para ficar na linha da busca: três seletores de
// 10rem e o "Limpar filtros". Se não couber ao lado da busca, o grupo inteiro
// desce para a linha de baixo. Com quatro seletores a medida é a mesma dos
// três (o quarto, Ação, vai para a segunda linha do grupo): a barra não pula
// quando a pessoa escolhe uma área. As medidas são as da grade em filtros.tsx.
const LARGURA_DOS_FILTROS: Record<number, string> = {
  2: "md:basis-[30rem]",
  3: "md:basis-[41rem]",
  4: "md:basis-[41rem]",
};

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
  const idDaBusca = useId();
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
          {/* UMA barra: a busca e os filtros lado a lado quando cabem. Cada
              grupo tem o rótulo em cima e o controle embaixo, com a mesma
              letra e o mesmo vão, então os rótulos ficam numa linha e os
              controles em outra. */}
          <div className="flex flex-wrap items-start gap-x-3 gap-y-4">
            <search className="min-w-0 max-md:w-full md:w-80 md:shrink-0">
              <form
                ref={formulario}
                key={chave}
                onSubmit={enviar}
                className="grid grid-cols-1 gap-2"
              >
                <label
                  htmlFor={idDaBusca}
                  className="text-sm font-medium text-tinta"
                >
                  Código, número ou nome
                </label>
                <div className="flex gap-2">
                  <input
                    id={idDaBusca}
                    name="busca"
                    type="search"
                    enterKeyHint="search"
                    maxLength={80}
                    aria-describedby={`${idDaBusca}-ajuda`}
                    className={CAMPO_DA_BUSCA}
                  />
                  <Botao
                    type="submit"
                    variante="secundario"
                    tamanho="campo"
                    carregando={buscando}
                    className="shrink-0"
                  >
                    Buscar
                  </Botao>
                </div>
                <p
                  id={`${idDaBusca}-ajuda`}
                  className="text-leitura text-apoio"
                >
                  Exemplos: EXT-014, 12, Carlos, 2º andar
                </p>
                <AvisoDeErro
                  mensagem={erroDaBusca?.texto}
                  resposta={erroDaBusca?.vez}
                />
              </form>
            </search>
            <div className="w-full md:hidden">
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
            {/* É um contêiner: os filtros se arrumam pela largura que
                receberam aqui, e não pela da tela. */}
            <div
              id={painel}
              className={cn(
                "@container min-w-0 grow-[3] max-md:w-full",
                LARGURA_DOS_FILTROS[
                  2 + (inicial.pessoas ? 1 : 0) + (filtros.area ? 1 : 0)
                ],
                !filtrar && "max-md:hidden",
              )}
            >
              <Filtros
                filtros={filtros}
                areas={inicial.areas}
                acoes={acoes}
                pessoas={inicial.pessoas}
                desdeOComeco={tudo}
                escolhendo={datasEm === chave}
                aoEscolherDatas={(abrir) =>
                  setDatasEm(abrir ? chave : undefined)
                }
                aoMudar={limparBusca}
              />
            </div>
          </div>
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
            className="@container overflow-hidden rounded-cartao border border-borda bg-tela text-leitura"
          >
            {/* Com 42rem ou mais de LISTA (e não de tela: o menu toma um
                pedaço, e a letra grande encolhe o que cabe): uma tabela só,
                com uma linha de grupo por dia. Hora tem largura fixa; Quem e
                Área alargam com a lista, em três degraus; a frase fica com
                o resto. */}
            <table className={`${TABELA} hidden @2xl:table`}>
              <thead>
                <tr>
                  <th scope="col" className={`${TH} w-20`}>
                    Hora
                  </th>
                  <th scope="col" className={`${TH} w-40 @4xl:w-52 @6xl:w-64`}>
                    Quem
                  </th>
                  <th scope="col" className={TH}>
                    O que aconteceu
                  </th>
                  <th scope="col" className={`${TH} w-36 @4xl:w-44 @6xl:w-52`}>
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
                      <td
                        className={`${CELULA} whitespace-nowrap tabular-nums`}
                      >
                        {horaDe(i.quando)}
                      </td>
                      {/* Nome comprido: uma linha, com reticências; inteiro
                          na dica e nos detalhes. */}
                      <td className={CELULA}>
                        <span
                          className="block truncate"
                          title={quemFez(i.autor)}
                        >
                          {quemFez(i.autor)}
                        </span>
                      </td>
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
                      <td className={`${CELULA} wrap-normal text-apoio`}>
                        {area(i.area)}
                      </td>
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
            {/* Lista estreita (celular, ou letra grande): duas linhas por
                registro (a frase; hora, quem e área), sob o título do dia. */}
            <div className="@2xl:hidden">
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
