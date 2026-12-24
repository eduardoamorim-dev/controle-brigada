import { cn } from "./cn";

// Fica fora de botao.tsx (que é "use client") para que páginas do servidor
// também possam dar a um <Link> a aparência de botão.

const variantes = {
  primario: "bg-acao text-sobre-acao hover:bg-acao-forte",
  secundario:
    "border border-linha-forte bg-painel text-texto hover:bg-fundo-recuo",
  discreto: "text-texto-suave hover:bg-fundo-recuo hover:text-texto",
  // Não é cheio: vermelho cheio quer dizer "ação principal". Quem usa põe o
  // ícone de lixeira, para não depender só da cor.
  perigo: "border border-critico bg-painel text-critico hover:bg-critico-suave",
} as const;

const tamanhos = {
  medio: "min-h-controle px-4 py-2 text-corpo",
  grande: "min-h-12 px-5 py-2 text-corpo",
} as const;

export type EstiloDoBotao = {
  variante?: keyof typeof variantes;
  tamanho?: keyof typeof tamanhos;
  className?: string;
};

export function classesDoBotao({
  variante = "primario",
  tamanho = "medio",
  className,
}: EstiloDoBotao = {}): string {
  return cn(
    "relative inline-flex select-none items-center justify-center gap-2 rounded-controle text-center",
    // cn() não resolve conflito: só um peso pode sair daqui.
    variante === "primario" && tamanho === "grande"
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
