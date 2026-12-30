import Link from "next/link";

/**
 * Cartão de número: rótulo, o número e uma linha de contexto. O cartão
 * inteiro é o link para a lista que tem aquela quantidade. O número cresce
 * com a largura do próprio cartão (20, 24 e 30), e no celular o rótulo
 * quebra em duas linhas em vez de cortar.
 *
 * As três partes moram nas linhas da FAIXA, e não em linhas do próprio cartão
 * (`grid-rows-subgrid`): a linha do rótulo tem, na fileira inteira, a altura
 * do rótulo mais comprido. Assim o número fica na mesma altura em todos os
 * cartões vizinhos, quebre o rótulo de cada um em uma, duas ou três linhas.
 * Por isso o cartão só se usa dentro de `FAIXA_DE_NUMEROS`.
 *
 * O vão entre as partes é margem, e não `gap`: o cartão sem contexto fica
 * com a terceira linha vazia, e um vão antes dela seria uma sobra no pé.
 */
export function Numero({
  rotulo,
  valor,
  contexto,
  href,
}: {
  rotulo: string;
  valor: string;
  contexto?: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      data-numero
      className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-0 rounded-cartao border border-borda bg-tela p-4 transition-colors hover:bg-recuado md:p-6"
    >
      <span className="w-full text-leitura text-apoio">{rotulo}</span>
      {/* Quem mede a largura é esta caixa, do tamanho do miolo do cartão, e
          não o cartão: um elemento medido (`@container`) não pode usar as
          linhas da grade de fora. */}
      <span className="@container/card mt-2 w-full min-w-0">
        <span className="block truncate text-xl font-semibold tabular-nums @[9rem]/card:text-2xl @[250px]/card:text-3xl">
          {valor}
        </span>
      </span>
      {contexto && (
        <span className="mt-2 w-full self-end text-leitura text-apoio">
          {contexto}
        </span>
      )}
    </Link>
  );
}

/**
 * Faixa de números: 2 colunas e, quando a área de conteúdo passa de 1024,
 * uma coluna por cartão, todas iguais. Quem não vê uma parte fica com menos
 * cartões, sem buraco: em duas colunas, o cartão que sobra sozinho na última
 * linha ocupa as duas. O rótulo e o contexto quebram a linha em vez de cortar.
 *
 * Cada cartão toma três linhas da faixa (rótulo, número, contexto). Com uma
 * coluna por cartão as três linhas são declaradas, e a do contexto leva a
 * sobra; em duas colunas elas nascem sozinhas, três a cada fileira de cartões.
 * Por isso a faixa não tem vão entre linhas (ele cairia no meio do cartão):
 * em duas colunas, quem afasta as fileiras é a margem do terceiro cartão em
 * diante.
 */
export const FAIXA_DE_NUMEROS =
  "grid grid-cols-2 gap-x-4 gap-y-0 [&>*:nth-child(n+3)]:mt-4 [&>*:last-child:nth-child(odd)]:col-span-2 @5xl/main:grid-flow-col @5xl/main:auto-cols-fr @5xl/main:grid-cols-none @5xl/main:grid-rows-[auto_auto_1fr] @5xl/main:[&>*:nth-child(n+3)]:mt-0 @5xl/main:[&>*:last-child:nth-child(odd)]:col-span-1";
