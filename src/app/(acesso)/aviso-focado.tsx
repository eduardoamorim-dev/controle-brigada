"use client";

import { useEffect, useRef } from "react";

/**
 * Para o aviso que toma o lugar do formulário. Como o que tinha o foco some,
 * ele vai para o aviso, e o leitor de tela diz o que aconteceu.
 */
export function AvisoFocado({ children }: { children: React.ReactNode }) {
  const aviso = useRef<HTMLDivElement>(null);

  useEffect(() => aviso.current?.focus(), []);

  return (
    <div ref={aviso} tabIndex={-1} className="rounded-controle">
      {children}
    </div>
  );
}
