"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import { confirmarPresenca } from "@/modulos/treinamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { useRecusa } from "../use-envio";
import { useAcao } from "./comum";

export function ConfirmarPresenca({ id }: { id: string }) {
  // O botão some quando dá certo: o foco vai ao nome do treinamento.
  const linha = useRef<HTMLElement | null>(null);
  const envio = useAcao(confirmarPresenca, () =>
    linha.current?.querySelector<HTMLElement>("[data-turma-link]")?.focus(),
  );
  const { estado, recusa, enviando, mandar } = envio;
  const devolver = useRecusa(envio);
  return (
    <div className="grid grid-cols-1 gap-2 max-md:basis-full">
      <Botao
        carregando={enviando}
        onClick={(e) => {
          linha.current = e.currentTarget.closest("[data-turma]");
          devolver(e.currentTarget);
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
