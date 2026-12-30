import Link from "next/link";

/**
 * Cartão de número: rótulo, o número e uma linha de contexto. O cartão
 * inteiro é o link para a lista que tem aquela quantidade. O número cresce
 * com a largura do próprio cartão (20, 24 e 30), e no celular o rótulo
 * quebra em duas linhas em vez de cortar.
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
      className="@container/card flex min-w-0 flex-col gap-2 rounded-cartao border border-borda bg-tela p-4 transition-colors hover:bg-recuado md:p-6"
    >
      <span className="w-full text-leitura text-apoio">{rotulo}</span>
      <span className="w-full truncate text-xl font-semibold tabular-nums @[9rem]/card:text-2xl @[250px]/card:text-3xl">
        {valor}
      </span>
      {contexto && (
        <span className="mt-auto w-full text-leitura text-apoio">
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
 */
export const FAIXA_DE_NUMEROS =
  "grid grid-cols-2 gap-4 [&>*:last-child:nth-child(odd)]:col-span-2 @5xl/main:grid-flow-col @5xl/main:auto-cols-fr @5xl/main:grid-cols-none @5xl/main:[&>*:last-child:nth-child(odd)]:col-span-1";
