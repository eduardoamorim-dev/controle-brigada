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

// Tabela dentro da moldura. O cabeçalho de coluna e a linha têm a mesma
// altura, que vem da densidade (40 ou 36): um bloco com tabela e um com
// lista, lado a lado, fecham na mesma altura. Letra do cabeçalho 14; a da
// célula vem da densidade. A borda fica na célula (e não na linha) para a
// altura já contar com ela. Ficam como classes, e não como componentes, para
// a tela escrever a própria <table> com os papéis certos.
export const TABELA =
  "w-full table-fixed border-separate border-spacing-0 text-leitura";
export const TH =
  "h-fileira border-b border-borda bg-recuado px-4 text-left align-middle text-sm font-medium whitespace-nowrap text-apoio";
export const TD =
  "h-fileira border-b border-borda px-4 align-middle whitespace-nowrap group-last:border-b-0";
export const TR = "group transition-colors hover:bg-recuado";
