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
      {/* `wrap-anywhere` é a rede de segurança: a palavra mais larga que o
          cartão quebra em vez de sair pela borda. */}
      <span className="w-full text-leitura text-apoio wrap-anywhere">
        {rotulo}
      </span>
      {/* Quem mede a largura é esta caixa, do tamanho do miolo do cartão, e
          não o cartão: um elemento medido (`@container`) não pode usar as
          linhas da grade de fora. */}
      <span className="@container/card mt-2 w-full min-w-0">
        <span className="block truncate text-xl font-semibold tabular-nums @[9rem]/card:text-2xl @[250px]/card:text-3xl">
          {valor}
        </span>
      </span>
      {contexto && (
        <span className="mt-2 w-full self-end text-leitura text-apoio wrap-anywhere">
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
 * Com a letra grande no celular (a área com menos de 18 letras de largura),
 * é uma coluna só: em duas, cada cartão ficava mais estreito que uma palavra
 * ("equipamentos", "Não-conformidades"), e ela saía pela borda. A medida é
 * em `rem` de propósito, para acompanhar a letra que a pessoa escolheu.
 *
 * Cada cartão toma três linhas da faixa (rótulo, número, contexto). Com uma
 * coluna por cartão as três linhas são declaradas, e a do contexto leva a
 * sobra; nos outros arranjos elas nascem sozinhas, três a cada fileira.
 * Por isso a faixa não tem vão entre linhas (ele cairia no meio do cartão):
 * quem afasta as fileiras é a margem de cima do cartão, do segundo em diante
 * numa coluna e do terceiro em diante em duas.
 */
export const FAIXA_DE_NUMEROS =
  "grid grid-cols-1 gap-x-4 gap-y-0 @max-2xs/main:[&>*:nth-child(n+2)]:mt-4 @2xs/main:grid-cols-2 @2xs/main:[&>*:nth-child(n+3)]:mt-4 @2xs/main:[&>*:last-child:nth-child(odd)]:col-span-2 @5xl/main:grid-flow-col @5xl/main:auto-cols-fr @5xl/main:grid-cols-none @5xl/main:grid-rows-[auto_auto_1fr] @5xl/main:[&>*:nth-child(n+3)]:mt-0 @5xl/main:[&>*:last-child:nth-child(odd)]:col-span-1";
