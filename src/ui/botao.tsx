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
  /** O giro toma o lugar do texto, sem mudar a largura. Peça `aria-label`. */
  noLugar?: boolean;
};

export function Botao({
  variante = "primario",
  tamanho = "medio",
  carregando = false,
  noLugar = false,
  className,
  children,
  disabled,
  // O padrão do HTML é "submit": sem isto, qualquer botão dentro de um
  // formulário o enviava. Quem envia pede type="submit".
  type = "button",
  ...resto
}: Props) {
  return (
    <motion.button
      type={type}
      disabled={disabled || carregando}
      // O Themes desenha o botão parado por este atributo.
      data-disabled={disabled || carregando || undefined}
      aria-busy={carregando || undefined}
      className={classesDoBotao({ variante, tamanho, className })}
      {...resto}
    >
      {carregando && !noLugar && (
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
      )}
      {carregando && noLugar ? (
        <>
          <span className="invisible">{children}</span>
          <LoaderCircle
            className="absolute size-5 animate-spin"
            aria-hidden="true"
          />
        </>
      ) : (
        children
      )}
    </motion.button>
  );
}

/** Botão de envio que mostra "carregando" enquanto o formulário é processado. */
export function BotaoEnviar(props: Omit<Props, "type" | "carregando">) {
  const { pending } = useFormStatus();
  return <Botao type="submit" carregando={pending} {...props} />;
}
