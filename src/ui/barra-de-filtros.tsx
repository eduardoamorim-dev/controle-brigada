import {
  Children,
  type ComponentProps,
  Fragment,
  isValidElement,
  type ReactNode,
} from "react";
import { cn } from "./cn";

/*
  A LINHA DE BUSCA E FILTROS de toda lista. Uma regra só:

  - A barra ocupa a largura do conteúdo e fecha na borda direita.
  - Cada filtro ocupa uma casa; as casas têm todas a mesma largura (12rem ou
    mais), e o que sobra se reparte entre elas.
  - A busca é elástica: fica com as casas que sobram na primeira linha
    (sempre duas ou mais) ou, se assim não fecha, com uma linha inteira só
    dela, e os filtros em grade abaixo. Sem busca, o elástico é o primeiro
    filtro.
  - Quando não cabe numa linha, a barra quebra em linhas CHEIAS: o número de
    colunas é escolhido para as casas fecharem um retângulo. Nunca fica um
    controle sozinho numa linha, a não ser na pilha de um por linha (celular).
  - Todos começam no mesmo topo. Com rótulo em cima, todos têm rótulo.

  A conta é pela largura da BARRA (contêiner), não da tela: o menu toma um
  pedaço, e a letra grande encolhe o que cabe.

  As classes abaixo saem de uma conta só (casa de 12rem, vão de 0,75rem):
  com M casas cabendo na largura e S filtros, entre as grades de até M
  colunas que fecham o retângulo vale a de menos linhas; no empate, a de
  elástico menor e, depois, a de mais colunas. Estão escritas por extenso
  porque o Tailwind só gera a classe que encontra inteira no código. Cada
  plano é: a grade, as casas da busca, as casas do primeiro filtro.
*/
type Plano = [grade: string, busca: string, primeiro: string];
const COM_BUSCA: Record<number, Plano> = {
  0: ["", "", ""],
  1: ["@[37.5rem]:grid-cols-3", "@[37.5rem]:col-span-2", ""],
  2: [
    "@[24.75rem]:grid-cols-2 @[50.25rem]:grid-cols-4",
    "@[24.75rem]:col-span-2",
    "",
  ],
  3: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[63rem]:grid-cols-5",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-3 @[63rem]:col-span-2",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-1",
  ],
  4: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[75.75rem]:grid-cols-6",
    "@[24.75rem]:col-span-2",
    "",
  ],
  5: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[50.25rem]:grid-cols-4 @[88.5rem]:grid-cols-7",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-3 @[88.5rem]:col-span-2",
    "@[24.75rem]:col-span-2 @[50.25rem]:col-span-1",
  ],
  6: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[50.25rem]:grid-cols-4 @[101.25rem]:grid-cols-8",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-3 @[50.25rem]:col-span-2",
    "",
  ],
  7: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[63rem]:grid-cols-5",
    "@[24.75rem]:col-span-2 @[63rem]:col-span-3",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-1",
  ],
  8: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[50.25rem]:grid-cols-4 @[63rem]:grid-cols-5",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-3 @[50.25rem]:col-span-4 @[63rem]:col-span-2",
    "@[37.5rem]:col-span-2 @[50.25rem]:col-span-1",
  ],
};
const SEM_BUSCA: Record<number, Plano> = {
  1: ["", "", ""],
  2: ["@[24.75rem]:grid-cols-2", "", ""],
  3: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3",
    "",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-1",
  ],
  4: ["@[24.75rem]:grid-cols-2 @[50.25rem]:grid-cols-4", "", ""],
  5: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[63rem]:grid-cols-5",
    "",
    "@[24.75rem]:col-span-2 @[63rem]:col-span-1",
  ],
  6: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[75.75rem]:grid-cols-6",
    "",
    "",
  ],
  7: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[50.25rem]:grid-cols-4 @[88.5rem]:grid-cols-7",
    "",
    "@[24.75rem]:col-span-2 @[37.5rem]:col-span-3 @[50.25rem]:col-span-2 @[88.5rem]:col-span-1",
  ],
  8: [
    "@[24.75rem]:grid-cols-2 @[37.5rem]:grid-cols-3 @[50.25rem]:grid-cols-4 @[101.25rem]:grid-cols-8",
    "",
    "@[37.5rem]:col-span-2 @[50.25rem]:col-span-1",
  ],
};

/**
 * Os filhos de verdade: o que vem dentro de `<>...</>` conta um a um. Cada
 * casa leva a chave do próprio filho (a que ele tem, ou a que o React lhe dá
 * pela posição entre os irmãos), com o caminho do `<>` na frente para não
 * repetir. Chave pela posição na barra não serve: quando um botão entra ou
 * sai antes (o "Limpar"), o React trocaria os vizinhos de casa e o foco
 * pularia para outro botão.
 */
function casasDe(
  filhos: ReactNode,
  caminho = "",
): { chave: string; casa: ReactNode }[] {
  return Children.toArray(filhos).flatMap((filho, i) => {
    const chave = `${caminho}/${isValidElement(filho) ? (filho.key ?? i) : i}`;
    return isValidElement<{ children?: ReactNode }>(filho) &&
      filho.type === Fragment
      ? casasDe(filho.props.children, chave)
      : [{ chave, casa: filho }];
  });
}

/** O máximo de filtros com conta feita; acima disso vale a do último. */
const TETO = 8;

/**
 * A barra. `busca` é o controle elástico (o campo de busca, com o que anda
 * colado nele, como um botão ao lado). Os filhos são os filtros, um por
 * casa; filho vazio (`false`, `null`) não conta. Um botão ("Limpar", um
 * atalho) entra como filho e enche a casa dele (`w-full`), como os filtros:
 * a linha fecha na borda e ele nunca fica sozinho.
 */
export function BarraDeFiltros({
  busca,
  children,
  className,
  soBuscaNoCelular = false,
  ...resto
}: Omit<ComponentProps<"div">, "children"> & {
  /**
   * Para quando a largura ainda não se sabe e os filtros foram desenhados à
   * espera: no celular eles somem e a busca fica com a linha inteira.
   */
  soBuscaNoCelular?: boolean;
  busca?: ReactNode;
  children?: ReactNode;
}) {
  const casas = casasDe(children);
  const quantos = Math.min(casas.length, TETO);
  const [grade, daBusca, doPrimeiro] = (busca ? COM_BUSCA : SEM_BUSCA)[
    quantos
  ] ?? ["", "", ""];
  return (
    <div className="@container">
      <div
        {...resto}
        className={cn(
          "grid grid-cols-1 items-start gap-3",
          grade,
          soBuscaNoCelular && "max-md:grid-cols-1!",
          className,
        )}
      >
        {busca && (
          <div
            className={cn(
              "min-w-0",
              daBusca,
              soBuscaNoCelular && "max-md:col-span-1!",
            )}
          >
            {busca}
          </div>
        )}
        {casas.map(({ chave, casa }, i) => (
          <div
            key={chave}
            className={cn(
              "min-w-0",
              i === 0 && doPrimeiro,
              soBuscaNoCelular && "max-md:hidden",
            )}
          >
            {casa}
          </div>
        ))}
      </div>
    </div>
  );
}
