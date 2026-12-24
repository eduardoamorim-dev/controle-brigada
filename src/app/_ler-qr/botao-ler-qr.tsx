"use client";

import { ScanQrCode } from "lucide-react";
import dynamic from "next/dynamic";
import { useLayoutEffect, useState } from "react";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";

// O leitor só é baixado por quem toca no botão.
const Janela = dynamic(
  () => import("./janela").then((m) => m.JanelaDeLeitura),
  {
    ssr: false,
  },
);

export function BotaoLerQr({
  rondaId,
  tipoDaRonda,
  primario = false,
  className,
}: {
  /** Lendo dentro de uma ronda: a resposta é sobre ela. */
  rondaId?: string;
  tipoDaRonda?: string;
  primario?: boolean;
  className?: string;
}) {
  const [foco, setFoco] = useState<HTMLElement>();
  // Ao sair da tela (o Next a guarda escondida), a janela fecha e a câmera
  // desliga.
  useLayoutEffect(() => () => setFoco(undefined), []);
  return (
    <>
      <Botao
        tamanho={primario ? "ronda" : "grande"}
        variante={primario ? "primario" : "secundario"}
        aria-haspopup="dialog"
        onClick={(e) => setFoco(e.currentTarget)}
        className={cn(className)}
      >
        <ScanQrCode className="size-5 shrink-0" aria-hidden="true" />
        Ler QR Code
      </Botao>
      {foco && (
        <Janela
          rondaId={rondaId}
          tipoDaRonda={tipoDaRonda}
          voltarFocoA={foco}
          aoFechar={() => setFoco(undefined)}
        />
      )}
    </>
  );
}
