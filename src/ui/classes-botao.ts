import { cn } from "./cn";

// Fica fora de botao.tsx (que é "use client") para que páginas do servidor
// também possam dar a um <Link> a aparência de botão.

const variantes = {
  primario: "bg-acao text-sobre-acao hover:bg-acao-forte",
  secundario:
    "border border-linha-forte bg-painel text-texto hover:bg-fundo-recuo",
  // Só com texto, não parece clicável: ganha a cara de link. Com ícone, o
  // desenho já diz (o de espera não conta).
  discreto: cn(
    "text-texto-suave hover:bg-fundo-recuo hover:text-texto",
    "[&:not(:has(svg:not(.animate-spin)))]:link-sublinhado",
    "[&:not(:has(svg:not(.animate-spin)))]:text-texto",
  ),
  // Não é cheio: vermelho cheio quer dizer "ação principal". Quem usa põe o
  // ícone de lixeira, para não depender só da cor.
  perigo: "border border-critico bg-painel text-critico hover:bg-critico-suave",
} as const;

const tamanhos = {
  // Só dentro da linha da lista; a barra da lista usa o médio.
  pequeno: "min-h-controle px-4 py-1 text-corpo lg:min-h-9",
  medio: "min-h-controle px-4 py-1.5 text-corpo",
  // 48 no celular e no acesso (que fixa a altura); 40 no computador.
  grande: "min-h-controle px-4 py-1.5 text-corpo",
  // Ao lado ou no lugar de um campo, na altura dele.
  campo: "min-h-campo px-4 py-1.5 text-corpo",
  // Ação principal da ronda e do detalhe, alcançada com o polegar.
  ronda: "min-h-14 px-4 py-1.5 text-corpo md:min-h-controle",
} as const;

export type EstiloDoBotao = {
  variante?: keyof typeof variantes;
  tamanho?: keyof typeof tamanhos;
  className?: string;
};

/** Botão no cabeçalho da página: no celular fica só o ícone, de 48 px. */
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
    "relative inline-flex select-none items-center justify-center gap-2 rounded-controle text-center",
    // cn() não resolve conflito: só um peso pode sair daqui.
    variante === "primario" && (tamanho === "grande" || tamanho === "ronda")
      ? "font-semibold"
      : "font-medium",
    // Rótulo longo ou letra gigante: quebra entre as palavras em vez de sair
    // do botão ou encostar na borda.
    "max-w-full text-balance",
    "transition-[color,background-color,border-color,scale] duration-150 disabled:opacity-60",
    // O botão afunda de leve ao toque. Em CSS, e não com whileTap: o envio
    // desabilita o botão antes de a tecla subir, e a animação ficava presa.
    "motion-safe:enabled:not-aria-disabled:active:scale-[0.97]",
    variantes[variante],
    tamanhos[tamanho],
    className,
  );
}
