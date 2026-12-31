import { cn } from "./cn";

// Fica fora de botao.tsx (que é "use client") para que páginas do servidor
// também possam dar a um <Link> a aparência de botão.
//
// O desenho é o do `Button` do Radix Themes, pelas classes que ele mesmo põe
// (`rt-BaseButton`, tamanho e variante): assim o <Link> e o <button> saem
// iguais, sem embrulhar cada um num componente. As medidas (altura do
// controle, letra) seguem a densidade e o toque por radix.css; as classes do
// Tailwind que sobram aqui são o que o Themes não tem.

const variantes = {
  // Neutro de propósito: o vermelho fica só para o que venceu e para a ação
  // que destrói. A ação principal se distingue por ser a única cheia.
  primario: "rt-variant-solid rt-high-contrast",
  secundario: "rt-variant-surface rt-high-contrast",
  // Só com texto, não parece clicável: ganha a cara de link. Com ícone, o
  // desenho já diz (o de espera não conta).
  discreto: cn(
    "rt-variant-ghost",
    "[&:not(:has(svg:not(.animate-spin)))]:link-sublinhado",
    // Desligado não: a tinta passaria por cima do cinza do Themes, e o botão
    // pareceria ligado.
    "[&:where(:not([data-disabled])):not(:has(svg:not(.animate-spin)))]:text-tinta",
    // O risco acompanha: na cor de link vivo, ficava mais forte que o rótulo.
    "data-disabled:decoration-current!",
  ),
  // A ação que destrói: vermelho, de contorno. Quem usa põe o ícone de
  // lixeira, para não depender só da cor.
  perigo: "rt-variant-outline botao-perigo",
} as const;

const tamanhos = {
  // As alturas vêm da densidade: o comando tem 40 (36 na compacta, 48 no
  // celular) e o pequeno 32 (44 no celular). É altura MÍNIMA: rótulo que
  // quebra em duas linhas faz o botão crescer em vez de cortar.
  // O pequeno é o de dentro de linha de lista, cabeçalho de bloco e paginação.
  pequeno: "rt-r-size-2 min-h-pequeno gap-1.5 px-3 py-1 text-leitura",
  medio: "rt-r-size-3",
  grande: "rt-r-size-3",
  // Ao lado ou no lugar de um campo, na altura dele (a mesma do comando).
  campo: "rt-r-size-3",
  // Ação principal da ronda e do detalhe, alcançada com o polegar.
  ronda: "rt-r-size-3 min-h-14 md:min-h-comando",
} as const;

export type EstiloDoBotao = {
  variante?: keyof typeof variantes;
  tamanho?: keyof typeof tamanhos;
  className?: string;
};

/**
 * O principal na linha de título: no celular, sozinho na linha de baixo. Lá
 * ele já tem a largura toda, então o recuo é menor e o rótulo que mesmo assim
 * não couber quebra, em vez de sair do botão ("Adicionar equipamento" na
 * letra 26). Onde o rótulo cabe, centrado, nada muda de lugar.
 */
export const PRINCIPAL_NO_CABECALHO =
  "shrink-0 whitespace-nowrap max-md:order-1 max-md:min-h-12 max-md:w-full max-md:px-[0.2rem] max-md:whitespace-normal";

/** Secundário pronto na linha de título: no celular fica só o ícone, de 48. */
export const NO_CABECALHO =
  "shrink-0 whitespace-nowrap max-md:size-toque max-md:px-0";

/** Secundário que no celular é só o ícone: sem borda nem fundo, como o "⋯". */
export const SO_ICONE_NO_CELULAR =
  "max-md:border-0 max-md:bg-transparent max-md:hover:bg-fundo-recuo";

export function classesDoBotao({
  variante = "primario",
  tamanho = "medio",
  className,
}: EstiloDoBotao = {}): string {
  return cn(
    "rt-reset rt-BaseButton rt-Button relative select-none gap-2 text-center",
    // cn() não resolve conflito: só um peso pode sair daqui.
    variante === "primario" && (tamanho === "grande" || tamanho === "ronda")
      ? "font-semibold"
      : "font-medium",
    // Rótulo longo ou letra gigante: quebra entre as palavras em vez de sair
    // do botão ou encostar na borda.
    "max-w-full text-balance",
    "transition-[color,background-color,border-color,scale] duration-150",
    // Com data-disabled (o Botao põe) o Themes já pinta o desligado de cinza, e
    // a opacidade por cima apagava o rótulo duas vezes. Sem o atributo (o do
    // cabeçalho, o que só espera o envio) ela é o único sinal de desligado.
    "disabled:not-data-disabled:opacity-50",
    // Ícone sem tamanho escrito tem 16, o da receita de componentes.
    "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    // O botão afunda de leve ao toque. Em CSS, e não com whileTap: o envio
    // desabilita o botão antes de a tecla subir, e a animação ficava presa.
    "motion-safe:enabled:not-aria-disabled:active:scale-[0.97]",
    variantes[variante],
    tamanhos[tamanho],
    className,
  );
}
