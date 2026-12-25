"use client";

import { LogOut } from "lucide-react";
import { useState, useTransition } from "react";
import { sairSemRedirecionar } from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { apagarTodosOsRascunhos } from "../../(app)/rondas/rascunho";
import {
  apagarTodosOsPacotes,
  temGuarda,
} from "../../(app)/rondas/sem-sinal/guarda";
import { apagarMarca } from "../../(app)/rondas/sem-sinal/marca-do-aparelho";
import { semCair } from "../sem-rede";

export function BotaoSair() {
  const [saindo, iniciar] = useTransition();
  const [falha, setFalha] = useState<string>();

  const sair = () =>
    iniciar(async () => {
      setFalha(undefined);
      // O pacote guardado sai antes de encerrar (a fila fica). Com limite de
      // tempo, e sem nunca impedir o Sair.
      if (temGuarda()) {
        await Promise.race([
          apagarTodosOsPacotes().catch(() => {}),
          new Promise((pronto) => setTimeout(pronto, 3000)),
        ]);
      }
      const { erro } = await semCair<{ erro?: string }>(async () => {
        await sairSemRedirecionar();
        return {};
      });
      // Recarrega a página inteira, para nada da sessão ficar na memória.
      if (erro) setFalha(`Você ainda não saiu. ${erro}`);
      else {
        apagarTodosOsRascunhos();
        // Nada neste aparelho abre sem rede em nome de quem saiu.
        apagarMarca();
        window.location.assign("/entrar");
      }
    });

  return (
    <div className="grid grid-cols-1 gap-4">
      <AvisoDeErro mensagem={falha} />
      <Botao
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
