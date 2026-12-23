import { Cabecalho } from "./cabecalho";

/**
 * O token do link vem no fragmento, que só o JavaScript lê. Fica fora de
 * qualquer Suspense: sem JavaScript, o que chega depois nunca aparece.
 */
export function SemJavaScript({ titulo }: { titulo: string }) {
  return (
    <noscript>
      <Cabecalho
        titulo={titulo}
        texto="Este link precisa do JavaScript ligado no navegador. Ligue e recarregue a página."
      />
    </noscript>
  );
}
