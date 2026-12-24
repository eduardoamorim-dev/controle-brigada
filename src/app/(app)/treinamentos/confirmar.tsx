"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import { confirmarPresenca } from "@/modulos/treinamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { useAcao } from "./comum";

export function ConfirmarPresenca({ id }: { id: string }) {
  // O botão some quando dá certo: o foco vai ao nome do treinamento.
  const linha = useRef<HTMLElement | null>(null);
  const { estado, recusa, enviando, mandar } = useAcao(confirmarPresenca, () =>
    linha.current?.querySelector("a")?.focus(),
  );
  return (
    <div className="grid grid-cols-1 gap-2 max-md:basis-full">
      <Botao
        carregando={enviando}
        onClick={(e) => {
          linha.current = e.currentTarget.closest("li");
          mandar({ id }, id);
        }}
      >
        <Check className="size-5" aria-hidden="true" />
        Confirmar presença
      </Botao>
      <AvisoDeErro mensagem={recusa} resposta={estado} />
    </div>
  );
}
