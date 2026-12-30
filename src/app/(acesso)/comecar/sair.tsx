"use client";

import { LogOut } from "lucide-react";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { useSair } from "../use-sair";

export function BotaoSair({
  variante,
}: {
  /** Onde a tela já tem a ação principal, o Sair é o secundário. */
  variante?: "secundario";
}) {
  const { sair, saindo, falha, pergunta } = useSair(() => {
    // Recarrega a página inteira, para nada da sessão ficar na memória.
    window.location.assign("/entrar");
    // Não termina: o botão segue girando até a entrada abrir.
    return new Promise<void>(() => {});
  });

  return (
    <div className="grid grid-cols-1 gap-4">
      <AvisoDeErro mensagem={falha && `Você ainda não saiu. ${falha}`} />
      <Botao
        variante={variante}
        tamanho="grande"
        className="w-full"
        carregando={saindo}
        onClick={sair}
      >
        <LogOut className="size-5 shrink-0" aria-hidden="true" />
        Sair
      </Botao>
      {pergunta}
    </div>
  );
}
