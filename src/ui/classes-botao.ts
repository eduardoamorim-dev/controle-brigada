import { cn } from "./cn";

// Fica fora de botao.tsx (que é "use client") para que páginas do servidor
// também possam dar a um <Link> a aparência de botão.

const variantes = {
  primario: "bg-acao text-sobre-acao hover:bg-acao-forte",
  secundario:
    "border border-linha-forte bg-painel text-texto hover:bg-fundo-recuo",
  discreto: "text-texto-suave hover:bg-fundo-recuo hover:text-texto",
} as const;

const tamanhos = {
  medio: "min-h-controle px-4 py-2 text-apoio",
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
    "relative inline-flex select-none items-center justify-center gap-2 rounded-controle text-center font-medium",
    // Com a letra gigante o rótulo quebra em vez de sair da tela.
    "max-w-full whitespace-nowrap max-[20rem]:whitespace-normal",
    "transition-colors duration-150 disabled:opacity-60",
    variantes[variante],
    tamanhos[tamanho],
    className,
  );
}
