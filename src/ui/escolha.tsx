"use client";

import { RadioGroup } from "radix-ui";
import { useId } from "react";

/** Uma entre poucas opções, em cartões que explicam cada uma. */
export function Escolha<V extends string>({
  rotulo,
  valor,
  aoMudar,
  opcoes,
}: {
  rotulo: string;
  valor: V | null;
  aoMudar: (valor: V) => void;
  opcoes: { valor: V; titulo: string; texto: string }[];
}) {
  const id = useId();
  return (
    <div className="grid grid-cols-1 gap-2">
      <p id={id} className="text-corpo font-medium">
        {rotulo}
      </p>
      <RadioGroup.Root
        aria-labelledby={id}
        value={valor ?? ""}
        onValueChange={(v) => aoMudar(v as V)}
        className="grid grid-cols-1 gap-3 max-w-formulario md:grid-cols-2"
      >
        {opcoes.map((o) => (
          <RadioGroup.Item
            key={o.valor}
            value={o.valor}
            className="group flex items-start gap-3 rounded-cartao border-2 border-linha bg-painel p-cartao text-left data-[state=checked]:border-texto"
          >
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-texto-suave group-data-[state=checked]:border-texto">
              <RadioGroup.Indicator className="size-2.5 rounded-full bg-texto" />
            </span>
            {/* Um número sem espaços, comprido, quebra em qualquer ponto
                em vez de estourar o cartão no celular. */}
            <span className="min-w-0 wrap-anywhere">
              <span className="block text-subtitulo">{o.titulo}</span>
              <span className="block text-corpo text-texto-suave">
                {o.texto}
              </span>
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
