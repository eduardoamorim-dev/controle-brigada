"use client";

import { LogOut } from "lucide-react";
import { useState, useTransition } from "react";
import { sairSemRedirecionar } from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { apagarTodosOsRascunhos } from "../../(app)/rondas/rascunho";
import { semCair } from "../sem-rede";
import { limparAparelho } from "./limpar-aparelho";

export function BotaoSair({
  variante,
}: {
  /** Onde a tela já tem a ação principal, o Sair é o secundário. */
  variante?: "secundario";
}) {
  const [saindo, iniciar] = useTransition();
  const [falha, setFalha] = useState<string>();

  const sair = () =>
    iniciar(async () => {
      setFalha(undefined);
      await limparAparelho();
      const { erro } = await semCair<{ erro?: string }>(async () => {
        await sairSemRedirecionar();
        return {};
      });
      // Recarrega a página inteira, para nada da sessão ficar na memória.
      if (erro) setFalha(`Você ainda não saiu. ${erro}`);
      else {
        apagarTodosOsRascunhos();
        window.location.assign("/entrar");
      }
    });

  return (
    <div className="grid grid-cols-1 gap-4">
      <AvisoDeErro mensagem={falha} />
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
    </div>
  );
}
