"use client";

import { useSearchParams } from "next/navigation";
import { AvisoDeSucesso } from "@/ui/aviso";

// Só estes recados. O texto nunca vem da URL, só a escolha entre eles.
const AVISOS = new Map([
  ["email-confirmado", "E-mail confirmado. Agora é só entrar."],
  ["senha-alterada", "Senha alterada. Entre com a senha nova."],
  ["convite-aceito", "Convite aceito. Entre com seu e-mail e a sua senha."],
  ["etiqueta", "Entre para abrir a etiqueta."],
]);

export function AvisoDaEntrada() {
  const mensagem = AVISOS.get(useSearchParams().get("aviso") ?? "");
  if (!mensagem) return null;

  return (
    <div className="mb-5">
      <AvisoDeSucesso mensagem={mensagem} />
    </div>
  );
}
