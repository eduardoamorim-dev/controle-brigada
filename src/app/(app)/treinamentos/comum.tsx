"use client";

import { useRouter } from "next/navigation";
import type { EstadoDoTreinamento } from "@/modulos/treinamentos/acoes";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../use-envio";

/**
 * As ações de treinamento recebem um objeto; o `useEnvio` manda FormData e
 * trava pelo campo `id`. Isto liga um ao outro.
 */
export function useAcao<P, T>(
  acao: (pedido: P) => Promise<EstadoDoTreinamento<T>>,
  aoDarCerto?: (resposta: EstadoDoTreinamento<T>) => void,
) {
  const router = useRouter();
  const recado = useRecado();
  const envio = useEnvio<EstadoDoTreinamento<T>>(
    (_, dados) => acao(JSON.parse(String(dados.get("pedido")))),
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoDarCerto?.(r);
      router.refresh();
    },
  );
  return {
    ...envio,
    /** `id` é a trava: o mesmo envio em voo não sai de novo. */
    mandar(pedido: P, id = "") {
      const dados = new FormData();
      dados.set("id", id);
      dados.set("pedido", JSON.stringify(pedido));
      envio.enviar(dados);
    },
  };
}
