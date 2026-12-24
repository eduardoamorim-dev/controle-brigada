"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Botao } from "@/ui/botao";

/** Uma parte que falhou diz que falhou: nunca vira zero. */
export function ParteComFalha() {
  const router = useRouter();
  const [indo, iniciar] = useTransition();
  return (
    <div className="flex flex-col gap-3 rounded-cartao border border-linha bg-painel p-cartao md:flex-row md:items-center md:justify-between">
      <p className="text-corpo">Não foi possível carregar esta parte.</p>
      <Botao
        variante="secundario"
        tamanho="grande"
        disabled={indo}
        onClick={() => iniciar(() => router.refresh())}
      >
        Tentar de novo
      </Botao>
    </div>
  );
}
