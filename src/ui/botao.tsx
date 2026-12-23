"use client";

import { LoaderCircle } from "lucide-react";
import { motion } from "motion/react";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { classesDoBotao, type EstiloDoBotao } from "./classes-botao";

type Props = Omit<ComponentProps<typeof motion.button>, "children"> & {
  children: React.ReactNode;
  variante?: EstiloDoBotao["variante"];
  tamanho?: EstiloDoBotao["tamanho"];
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
      className={classesDoBotao({ variante, tamanho, className })}
      {...resto}
    >
      {carregando && (
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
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
