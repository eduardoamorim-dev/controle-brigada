import { Flex, TextField } from "@radix-ui/themes";
import { Label } from "radix-ui";
import { type ComponentProps, useId } from "react";
import { cn } from "./cn";

type Props = Omit<ComponentProps<"input">, "id"> & {
  rotulo: string;
  name: string;
  ajuda?: string;
  erro?: string;
};

/**
 * Rótulo, campo de texto, ajuda e erro, já ligados para leitores de tela. O
 * campo é o `TextField` do Radix Themes (tamanho 3: letra de leitura e a
 * altura do controle, que seguem a densidade e o toque por radix.css); o
 * rótulo, a ajuda e o erro são nossos, porque o Themes não os tem.
 */
export function Campo({
  rotulo,
  name,
  ajuda,
  erro,
  className,
  ...resto
}: Props) {
  // Não usa o `name`: com as páginas escondidas pelo Next, haveria id repetido.
  const id = useId();
  const descricao = erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined;

  return (
    <Flex direction="column" gap="2" minWidth="0">
      <Label.Root htmlFor={id} className="text-corpo font-medium text-tinta">
        {rotulo}
      </Label.Root>
      <TextField.Root
        id={id}
        name={name}
        size="3"
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricao}
        className={cn("w-full min-w-0", className)}
        // Os tipos do Themes são os de texto, data e número: os que usamos.
        {...(resto as ComponentProps<typeof TextField.Root>)}
      />
      {erro ? (
        <p id={`${id}-erro`} className="text-leitura text-vencido">
          {erro}
        </p>
      ) : ajuda ? (
        <p id={`${id}-ajuda`} className="text-leitura text-apoio">
          {ajuda}
        </p>
      ) : null}
    </Flex>
  );
}
