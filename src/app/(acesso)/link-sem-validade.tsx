"use client";

import { Link2Off } from "lucide-react";
import { TelaDeEstado } from "@/ui/tela-de-estado";
import { AvisoFocado } from "./aviso-focado";

/**
 * Toma o lugar do formulário quando o link do e-mail não vale. É uma tela de
 * estado dentro da coluna de entrada; o foco vai para ela, e o leitor de tela
 * diz o que aconteceu.
 */
export function LinkSemValidade({
  titulo,
  mensagem,
  children,
}: {
  titulo: string;
  /** A frase do servidor. */
  mensagem?: string;
  children: React.ReactNode;
}) {
  return (
    <AvisoFocado>
      <TelaDeEstado
        icone={Link2Off}
        titulo={titulo}
        texto={mensagem ?? ""}
        erro
      >
        {children}
      </TelaDeEstado>
    </AvisoFocado>
  );
}
