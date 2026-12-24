// A tabela é desenhada com `grid`, que em alguns leitores apaga os papéis da
// própria marcação: eles vão escritos.
// biome-ignore-all lint/a11y/noRedundantRoles: ver acima
// biome-ignore-all lint/a11y/useSemanticElements: ver acima
"use client";

import { ArrowDown, ArrowUp, type LucideIcon } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "./cn";
import { EsqueletoDaLista } from "./esqueleto";

export type Coluna = {
  id: string;
  titulo: string;
  /** Faixa da grade; a flexível leva `minmax`, para as linhas alinharem. */
  trilha: string;
  /** Largura da lista, em rem, abaixo da qual a coluna some. */
  desde?: number;
  /** O título só existe para o leitor de tela. */
  tituloEscondido?: boolean;
  ordena?: boolean;
};

export type Grupo<T> = {
  id: string;
  nome: string;
  icone: LucideIcon;
  /** Cor do ícone: só ele tem cor. */
  tom: string;
  itens: T[];
};

export type Ordem = { coluna: string; sentido: 1 | -1 };

/** Um clique sobe, outro desce, o terceiro volta ao padrão. */
export function useOrdem(padrao: string) {
  const [escolha, setEscolha] = useState<Ordem>();
  const ordem: Ordem = escolha ?? { coluna: padrao, sentido: 1 };
  const ordenar = (coluna: string) =>
    setEscolha(
      coluna !== ordem.coluna
        ? { coluna, sentido: 1 }
        : ordem.sentido === 1
          ? { coluna, sentido: -1 }
          : undefined,
    );
  return { ordem, ordenar };
}

export type Forma = {
  /** Item de duas ou três linhas no lugar da linha de tabela. */
  item: boolean;
  /** Se a coluna coube. */
  tem: (coluna: string) => boolean;
};

// A largura que decide é a da lista, não a da tela: o menu toma um pedaço.
function useLargura() {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState<number>();
  useLayoutEffect(() => {
    const no = caixa.current;
    if (!no) return;
    const medir = () => {
      // Zero é a página guardada escondida pelo Next: fica como estava.
      if (!no.clientWidth) return;
      const raiz = getComputedStyle(document.documentElement).fontSize;
      setLargura(no.clientWidth / Number.parseFloat(raiz));
    };
    medir();
    const olho = new ResizeObserver(medir);
    olho.observe(no);
    return () => olho.disconnect();
  }, []);
  return { caixa, largura };
}

/**
 * Toda lista de registros: tabela com cabeçalho preso e grupos; quando não
 * cabe, itens. Só uma das duas existe na página, para o leitor de tela não ler
 * tudo dobrado. Quem usa desenha a linha, com `LinhaDaTabela` ou `ItemDaLista`.
 */
export function Lista<T>({
  nome,
  colunas,
  itemAbaixoDe,
  grupos,
  ordem,
  aoOrdenar,
  linha,
}: {
  nome: string;
  colunas: Coluna[];
  /** Largura da lista, em rem. */
  itemAbaixoDe: number;
  grupos: Grupo<T>[];
  ordem: Ordem;
  aoOrdenar: (coluna: string) => void;
  linha: (item: T, forma: Forma) => ReactNode;
}) {
  const { caixa, largura = 0 } = useLargura();
  const visiveis = colunas.filter((c) => largura >= (c.desde ?? 0));
  const forma: Forma = {
    item: largura < itemAbaixoDe,
    tem: (id) => visiveis.some((c) => c.id === id),
  };
  const comGente = grupos.filter((g) => g.itens.length > 0);

  return (
    <div ref={caixa} className="-mx-pagina border-t border-linha">
      {!largura ? (
        <div className="px-pagina">
          <EsqueletoDaLista />
        </div>
      ) : forma.item ? (
        comGente.map(({ id, nome, icone: Icone, tom, itens }) => (
          <section key={id}>
            <h2 className="flex min-h-10 items-center gap-2 border-b border-linha bg-fundo-recuo px-pagina text-corpo font-medium">
              <Icone
                className={cn("size-4.5 shrink-0", tom)}
                aria-hidden="true"
              />
              {nome}
              <span className="font-normal text-texto-suave tabular-nums">
                {itens.length}
              </span>
            </h2>
            <ul>{itens.map((item) => linha(item, forma))}</ul>
          </section>
        ))
      ) : (
        <table
          role="table"
          className="block w-full text-left text-corpo"
          style={
            {
              "--trilhas": visiveis.map((c) => c.trilha).join(" "),
            } as React.CSSProperties
          }
        >
          <caption className="sr-only">{nome}</caption>
          {/* Preso logo abaixo do cabeçalho da página, quando ele prende. */}
          <thead
            role="rowgroup"
            data-titulos
            className="z-[5] block border-b border-linha bg-fundo [@media(height>=34rem)_and_(width>=20rem)]:sticky [@media(height>=34rem)_and_(width>=20rem)]:top-[calc(3.5rem+env(safe-area-inset-top))]"
          >
            <tr
              role="row"
              className="grid h-9 grid-cols-(--trilhas) items-center gap-x-4 px-pagina"
            >
              {visiveis.map((c) => {
                const ativa = c.ordena && ordem.coluna === c.id;
                const Seta = ordem.sentido === 1 ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={c.id}
                    role="columnheader"
                    scope="col"
                    aria-sort={
                      ativa
                        ? ordem.sentido === 1
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    className={cn(
                      "min-w-0 text-legenda font-medium",
                      ativa ? "text-texto" : "text-texto-suave",
                    )}
                  >
                    {c.ordena ? (
                      <button
                        type="button"
                        onClick={() => aoOrdenar(c.id)}
                        className="flex h-8 max-w-full items-center gap-1 rounded-controle"
                      >
                        <span className="truncate">{c.titulo}</span>
                        {ativa && (
                          <Seta
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ) : (
                      <span
                        className={
                          c.tituloEscondido ? "sr-only" : "block truncate"
                        }
                      >
                        {c.titulo}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          {comGente.map(({ id, nome, icone: Icone, tom, itens }) => (
            <tbody key={id} role="rowgroup" className="block">
              <tr
                role="row"
                className="flex min-h-9 items-center border-b border-linha bg-fundo-recuo px-pagina"
              >
                <th
                  role="rowheader"
                  scope="rowgroup"
                  colSpan={visiveis.length}
                  className="flex items-center gap-2 font-medium"
                >
                  <Icone
                    className={cn("size-4.5 shrink-0", tom)}
                    aria-hidden="true"
                  />
                  {nome}
                  <span className="font-normal text-texto-suave tabular-nums">
                    {itens.length}
                  </span>
                </th>
              </tr>
              {itens.map((item) => linha(item, forma))}
            </tbody>
          ))}
        </table>
      )}
    </div>
  );
}

// O foco fica no botão do nome, mas o contorno abraça a linha inteira.
const FUNDO =
  "relative border-b border-linha transition-colors duration-150 hover:bg-fundo-recuo active:bg-linha has-[[data-state=open]]:bg-fundo-recuo";

export function LinhaDaTabela({ className, ...resto }: ComponentProps<"tr">) {
  return (
    <tr
      role="row"
      data-linha
      className={cn(
        FUNDO,
        "grid min-h-11 grid-cols-(--trilhas) items-center gap-x-4 px-pagina",
        className,
      )}
      {...resto}
    />
  );
}

export function Celula({ className, ...resto }: ComponentProps<"td">) {
  return <td role="cell" className={cn("min-w-0", className)} {...resto} />;
}

export function ItemDaLista({ className, ...resto }: ComponentProps<"li">) {
  return (
    <li
      data-linha
      className={cn(
        FUNDO,
        "flex min-h-18 items-center gap-2 py-3 pr-[calc(var(--spacing-pagina)-0.75rem)] pl-pagina",
        className,
      )}
      {...resto}
    />
  );
}

/** O que abre o item: um botão com o nome, esticado sobre a linha inteira. */
export function NomeDaLinha({ className, ...resto }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "block max-w-full scroll-mt-9 text-left font-medium",
        "after:absolute after:inset-0 focus-visible:outline-none",
        "focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foco",
        className,
      )}
      {...resto}
    />
  );
}
