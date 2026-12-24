import { Cabecalho } from "./cabecalho";

/** Espera das telas abertas por link de e-mail. */
export function Carregando({
  titulo,
  texto,
}: {
  titulo: string;
  texto: string;
}) {
  return (
    <output className="block">
      <Cabecalho titulo={titulo} texto={texto} />
      <div
        className="min-h-campo animate-pulse rounded-controle bg-linha/60"
        aria-hidden="true"
      />
    </output>
  );
}
