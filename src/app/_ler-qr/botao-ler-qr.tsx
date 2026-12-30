"use client";

import { ScanQrCode } from "lucide-react";
import dynamic from "next/dynamic";
import { useLayoutEffect, useState } from "react";
import { Botao } from "@/ui/botao";
import {
  NO_CABECALHO,
  PRINCIPAL_NO_CABECALHO,
  SO_ICONE_NO_CELULAR,
} from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { aoSairDaTela } from "@/ui/segurar-saida";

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
  naBarra = false,
  className,
}: {
  /** Lendo dentro de uma ronda: a resposta é sobre ela. */
  rondaId?: string;
  tipoDaRonda?: string;
  primario?: boolean;
  noCabecalho?: boolean;
  /**
   * Na barra de baixo do celular: ícone em cima e "Ler QR" embaixo, cheio,
   * no meio dos destinos. Abre a mesma janela de leitura.
   */
  naBarra?: boolean;
  className?: string;
}) {
  const [foco, setFoco] = useState<HTMLElement>();
  // Ao sair da tela (o Next a guarda escondida), a janela fecha e a câmera
  // desliga.
  useLayoutEffect(() => () => setFoco(undefined), []);
  const janela = foco && (
    <Janela
      rondaId={rondaId}
      tipoDaRonda={tipoDaRonda}
      voltarFocoA={foco}
      aoFechar={() => setFoco(undefined)}
    />
  );
  if (naBarra) {
    return (
      <>
        {/* <button> puro: o Botao traria a altura e o recuo dele junto. */}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label="Ler QR Code"
          onClick={(e) => {
            const botao = e.currentTarget;
            // A leitura leva a outra tela.
            aoSairDaTela(() => setFoco(botao));
          }}
          className={cn(
            // `flex-auto` e sem quebra: no modo apertado da barra (navegacao.tsx)
            // o botão fica do tamanho de "Ler QR" mais a parte dele da sobra.
            "flex h-12 min-w-0 flex-auto flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-controle bg-principal text-leitura font-medium text-sobre-principal",
            className,
          )}
        >
          <ScanQrCode className="size-5 shrink-0" aria-hidden="true" />
          Ler QR
        </button>
        {janela}
      </>
    );
  }
  return (
    <>
      <Botao
        tamanho={noCabecalho ? "medio" : primario ? "ronda" : "grande"}
        variante={primario ? "primario" : "secundario"}
        aria-haspopup="dialog"
        aria-label="Ler QR Code"
        onClick={(e) => {
          const botao = e.currentTarget;
          // A leitura leva a outra tela.
          aoSairDaTela(() => setFoco(botao));
        }}
        className={cn(
          noCabecalho &&
            (primario
              ? PRINCIPAL_NO_CABECALHO
              : cn(NO_CABECALHO, SO_ICONE_NO_CELULAR)),
          className,
        )}
      >
        <ScanQrCode className="size-5 shrink-0" aria-hidden="true" />
        <span className={cn(noCabecalho && !primario && "max-md:sr-only")}>
          Ler QR Code
        </span>
      </Botao>
      {janela}
    </>
  );
}
