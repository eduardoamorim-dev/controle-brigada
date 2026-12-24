"use client";

import { ScanQrCode } from "lucide-react";
import dynamic from "next/dynamic";
import { useLayoutEffect, useState } from "react";
import { Botao } from "@/ui/botao";
import { NO_CABECALHO, SO_ICONE_NO_CELULAR } from "@/ui/classes-botao";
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
  noCabecalho = false,
  className,
}: {
  /** Lendo dentro de uma ronda: a resposta é sobre ela. */
  rondaId?: string;
  tipoDaRonda?: string;
  primario?: boolean;
  noCabecalho?: boolean;
  className?: string;
}) {
  const [foco, setFoco] = useState<HTMLElement>();
  // Ao sair da tela (o Next a guarda escondida), a janela fecha e a câmera
  // desliga.
  useLayoutEffect(() => () => setFoco(undefined), []);
  return (
    <>
      <Botao
        tamanho={noCabecalho ? "medio" : primario ? "ronda" : "grande"}
        variante={primario ? "primario" : "secundario"}
        aria-haspopup="dialog"
        aria-label="Ler QR Code"
        onClick={(e) => setFoco(e.currentTarget)}
        className={cn(
          noCabecalho && NO_CABECALHO,
          noCabecalho && !primario && SO_ICONE_NO_CELULAR,
          className,
        )}
      >
        <ScanQrCode className="size-5 shrink-0" aria-hidden="true" />
        <span className={cn(noCabecalho && "max-md:sr-only")}>Ler QR Code</span>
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
