import { Card } from "@radix-ui/themes";
import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Moldura de um bloco que traz uma lista ou tabela: borda, canto de 12,
 * cabeçalho de 48 px com linha embaixo. O cabeçalho e as células usam o mesmo
 * recuo lateral (16), então o título e a primeira coluna começam juntos.
 *
 * O bloco é um contêiner com nome (`bloco`): quem está dentro decide o que
 * mostrar pela largura DELE (`@md/bloco:`), e não pela da tela, porque o menu
 * e a grade tomam um pedaço.
 *
 * A moldura é o `Card` do Radix Themes, sem o recuo dele: aqui a lista
 * encosta nas bordas, e quem recua é o cabeçalho e cada célula.
 */
export function Bloco({
  titulo,
  acao,
  className,
  children,
}: {
  titulo: string;
  /** Fica à direita do título, na mesma linha. */
  acao?: ReactNode;
  /** Quantas colunas da grade o bloco ocupa. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card asChild size="3" variant="surface">
      <section
        data-bloco
        className={cn("@container/bloco flex min-w-0 flex-col p-0", className)}
      >
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-borda px-4">
          <h2 className="truncate text-base font-semibold">{titulo}</h2>
          {acao}
        </header>
        {children}
      </section>
    </Card>
  );
}

// Tabela dentro da moldura, com o desenho da Table do Radix Themes: são as
// classes dela (`rt-Table…`), tamanho 3, sem moldura própria (`ghost`),
// porque quem emoldura é o bloco. A altura da linha vem da densidade (40 ou
// 36) e o recuo é de 4 por 16: as duas medidas estão no arquivo de ajuste. A
// linha de baixo é a sombra de dentro da célula, que não soma na altura. Um
// bloco com tabela e um com lista, lado a lado, fecham na mesma altura.
// Ficam como classes, e não como componentes, para a tela escrever a própria
// <table> com os papéis certos.
//
// `relative`: o texto só para leitor de tela (`sr-only`) é absoluto, e sem
// isto a referência dele fica fora da moldura que corta a lista: ele escapa
// do corte e alarga a página no celular. Com a tabela como referência, o
// corte da moldura volta a valer para ele, em toda lista de uma vez.
export const TABELA =
  "rt-TableRoot rt-r-size-3 rt-variant-ghost rt-TableRootTable relative table-fixed";
export const TH =
  "rt-TableCell rt-TableColumnHeaderCell bg-recuado whitespace-nowrap";
export const TD = "rt-TableCell whitespace-nowrap group-last:shadow-none";
export const TR = "rt-TableRow group transition-colors hover:bg-recuado";
