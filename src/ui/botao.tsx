"use client";

import { LoaderCircle } from "lucide-react";
import { motion } from "motion/react";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "./cn";

const variantes = {
  primario: "bg-acao text-sobre-acao hover:bg-acao-forte",
  secundario:
    "border border-linha-forte bg-painel text-texto hover:bg-fundo-recuo",
  discreto: "text-texto-suave hover:bg-fundo-recuo hover:text-texto",
} as const;

const tamanhos = {
  medio: "h-10 px-4 text-sm",
  grande: "h-12 px-5 text-[15px]",
} as const;

type Props = Omit<ComponentProps<typeof motion.button>, "children"> & {
  children: React.ReactNode;
  variante?: keyof typeof variantes;
  tamanho?: keyof typeof tamanhos;
  carregando?: boolean;
};

export function Botao({
  variante = "primario",
  tamanho = "medio",
  carregando = false,
  className,
  children,
  disabled,
  ...resto
}: Props) {
  return (
    <motion.button
      // O botão afunda de leve ao toque: resposta imediata, sem chamar atenção.
      whileTap={disabled || carregando ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.1 }}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      className={cn(
        "relative inline-flex select-none items-center justify-center gap-2 rounded-controle font-medium",
        "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60",
        variantes[variante],
        tamanhos[tamanho],
        className,
      )}
      {...resto}
    >
      {carregando && (
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      )}
      {children}
    </motion.button>
  );
}

/** Botão de envio que mostra "carregando" enquanto o formulário é processado. */
export function BotaoEnviar(props: Omit<Props, "type" | "carregando">) {
  const { pending } = useFormStatus();
  return <Botao type="submit" carregando={pending} {...props} />;
}
