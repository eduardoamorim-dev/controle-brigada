import { Flex, TextArea } from "@radix-ui/themes";
import { type ComponentProps, useId } from "react";

/** Área de texto com a aparência do Campo: a `TextArea` do Radix Themes. */
export function AreaDeTexto({
  rotulo,
  ajuda,
  erro,
  ...resto
}: Omit<ComponentProps<"textarea">, "id"> & {
  rotulo: string;
  ajuda?: string;
  erro?: string;
}) {
  const id = useId();
  return (
    <Flex direction="column" gap="2" minWidth="0">
      <label htmlFor={id} className="text-corpo font-medium">
        {rotulo}
      </label>
      {ajuda && (
        <p id={`${id}-ajuda`} className="text-leitura text-apoio">
          {ajuda}
        </p>
      )}
      <TextArea
        id={id}
        size="3"
        rows={8}
        aria-invalid={erro ? true : undefined}
        aria-describedby={
          [ajuda && `${id}-ajuda`, erro && `${id}-erro`]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className="w-full min-w-0"
        {...(resto as ComponentProps<typeof TextArea>)}
      />
      {erro && (
        <p id={`${id}-erro`} className="text-leitura text-vencido">
          {erro}
        </p>
      )}
    </Flex>
  );
}
