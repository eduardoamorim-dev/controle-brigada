"use client";

import { AvisoDeErro } from "@/ui/aviso";
import { AvisoFocado } from "./aviso-focado";

/** Toma o lugar do formulário quando o link do e-mail não vale. */
export function LinkSemValidade({
  titulo,
  mensagem,
  children,
}: {
  titulo: string;
  mensagem?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <h1 className="mb-6 text-titulo wrap-anywhere">{titulo}</h1>
      <div className="grid grid-cols-1 gap-5">
        <AvisoFocado>
          <AvisoDeErro mensagem={mensagem} />
        </AvisoFocado>
        {children}
      </div>
    </>
  );
}
