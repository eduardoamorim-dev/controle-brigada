"use client";

import { type ComponentProps, useLayoutEffect, useState } from "react";
import { cn } from "./cn";

// Sobrevive à troca de página: quem cria marca, e a lista acende ao aparecer.
// Fica só na memória do navegador, nunca no endereço.
let marcado: string | undefined;

export function marcarNovo(id: string | undefined) {
  marcado = id;
}

/** True por um instante para o item que acabou de ser criado. */
export function useItemNovo(id: string): boolean {
  const [novo, setNovo] = useState(false);
  useLayoutEffect(() => {
    if (marcado !== id) return;
    setNovo(true);
    const fim = setTimeout(() => {
      marcado = undefined;
      setNovo(false);
    }, 1200);
    return () => clearTimeout(fim);
  }, [id]);
  return novo;
}

export function ItemNovo({
  id,
  className,
  ...resto
}: ComponentProps<"li"> & { id: string }) {
  const novo = useItemNovo(id);
  return <li className={cn(className, novo && "animate-acender")} {...resto} />;
}
