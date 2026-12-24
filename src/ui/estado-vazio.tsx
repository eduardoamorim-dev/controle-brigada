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
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  /** O botão que resolve o vazio, quando houver o que fazer. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-cartao border border-linha bg-painel px-cartao py-16 text-center shadow-cartao">
      <span className="flex size-12 items-center justify-center rounded-cartao border border-linha bg-fundo-recuo text-texto-suave">
        <Icone className="size-6" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-subtitulo">{titulo}</h2>
      <p className="mt-2 max-w-leitura text-pretty text-corpo text-texto-suave">
        {texto}
      </p>
      {children && (
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  );
}
