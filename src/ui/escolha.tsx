"use client";

import { RadioGroup } from "@radix-ui/themes";
import { useId } from "react";

/**
 * Uma entre poucas opções, em cartões que explicam cada uma. O grupo e a
 * bolinha são o `RadioGroup` do Radix Themes; o cartão em volta é nosso.
 */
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
        size="3"
        highContrast
        aria-labelledby={id}
        value={valor ?? ""}
        onValueChange={(v) => aoMudar(v as V)}
        className="grid max-w-formulario grid-cols-1 gap-3 md:grid-cols-2"
      >
        {opcoes.map((o) => (
          // O cartão inteiro é o rótulo da bolinha: clicar nele escolhe.
          // biome-ignore lint/a11y/noLabelWithoutControl: a bolinha do Themes é o controle de dentro
          <label
            key={o.valor}
            className="flex cursor-pointer items-start gap-3 rounded-cartao border-2 border-linha bg-painel p-cartao text-left has-data-[state=checked]:border-texto"
          >
            <RadioGroup.Item value={o.valor} className="mt-0.5 shrink-0" />
            {/* Um número sem espaços, comprido, quebra em qualquer ponto
                em vez de estourar o cartão no celular. */}
            <span className="min-w-0 wrap-anywhere">
              <span className="block text-subtitulo">{o.titulo}</span>
              <span className="block text-corpo text-texto-suave">
                {o.texto}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
