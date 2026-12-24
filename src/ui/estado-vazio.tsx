import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Lista ou área sem nada ainda. Fica dentro da página, com `h2`; para
 * substituir a página inteira existe a TelaDeEstado.
 */
export function EstadoVazio({
  icone: Icone,
  titulo,
  texto,
  naLista = false,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  /** Dentro de uma lista: à esquerda, sem cartão, no recuo das linhas. */
  naLista?: boolean;
  /** O botão que resolve o vazio, quando houver o que fazer. */
  children?: ReactNode;
}) {
  return (
    <div
      className={
        naLista
          ? "flex flex-col items-start pt-12 pb-6"
          : "flex flex-col items-center rounded-cartao border border-linha bg-painel px-cartao py-16 text-center shadow-cartao"
      }
    >
      <span
        className={`${naLista ? "size-10" : "size-12"} flex items-center justify-center rounded-cartao border border-linha bg-fundo-recuo text-texto-suave`}
      >
        <Icone className="size-6" aria-hidden="true" />
      </span>
      <h2 className={`text-subtitulo ${naLista ? "mt-3" : "mt-4"}`}>
        {titulo}
      </h2>
      <p
        className={`${naLista ? "mt-3 max-w-[36rem]" : "mt-2 max-w-leitura"} text-pretty text-corpo text-texto-suave`}
      >
        {texto}
      </p>
      {children && (
        <div
          className={`flex flex-wrap gap-3 ${naLista ? "mt-3" : "mt-6 justify-center"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
