"use client";

import {
  createContext,
  type PointerEvent,
  type ReactNode,
  useContext,
} from "react";

// A trava do grupo, para as peças de dentro que não a percebem sozinhas.
const Trava = createContext(false);

/**
 * Verdadeiro dentro de uma `Travavel` travada. É para a peça que precisa
 * dizer ao Radix que está travada (a `Selecao`); a tela não precisa disto.
 */
export function useTravado() {
  return useContext(Trava);
}

/**
 * Para o gatilho de uma peça do Radix que abre ao APERTAR o ponteiro (o
 * seletor, o menu). O navegador não entrega clique a um botão travado pelo
 * `<fieldset disabled>`, mas entrega o apertar do ponteiro, e o Radix abria a
 * lista com o grupo travado. Cancelado aqui, o Radix não age. Vale também
 * para o `<fieldset disabled>` escrito à mão, fora da `Travavel`.
 */
export function naoAbrirTravado(evento: PointerEvent<HTMLElement>) {
  if (evento.currentTarget.matches(":disabled")) evento.preventDefault();
}

/**
 * O `<fieldset>` que trava os campos de um formulário durante o envio.
 *
 * A disposição (grade, vãos, colunas) vai em `className` e cai no `<div>` de
 * dentro, nunca no próprio fieldset. O porquê é um defeito do Chromium 152 (o
 * navegador do portal do time; no Chrome 159 já não acontece). Quando, na
 * mesma atualização de tela,
 *   1. sai um nó de dentro de um recipiente de consulta (`@container`, como o
 *      `Bloco` de `./bloco`) que está dentro de um fieldset (trocar um texto
 *      já conta), e
 *   2. entra uma caixa nova como filha DIRETA desse fieldset (um bloco que
 *      aparece, um aviso),
 * o recipiente deixa de desenhar o que tem dentro: fica só a borda, com 2 px,
 * até recarregar. Com um `<div>` entre o fieldset e os blocos, a caixa nova
 * deixa de ser filha direta e nada some.
 *
 * Caso mínimo, sem React: um fieldset com duas `<section>` de
 * `container-type: inline-size`, cada uma com um `<p>`; troque o
 * `textContent` do primeiro `<p>` e, em seguida, acrescente uma terceira
 * `<section>` ao fieldset. A primeira fica com a altura das bordas.
 *
 * Por isso: bloco ou aviso que aparece e some vai sempre aqui dentro, e não
 * como filho de um `<fieldset>` escrito à mão.
 *
 * Além do `disabled` do fieldset, a trava desce por contexto (`useTravado`):
 * a `Selecao` lê e se trava sozinha, sem a tela passar `disabled` a cada uma.
 */
export function Travavel({
  travado,
  className,
  children,
}: {
  /** Verdadeiro enquanto o envio corre: os campos de dentro não respondem. */
  travado: boolean;
  /** A disposição do conteúdo (vai no `<div>` de dentro). */
  className?: string;
  children: ReactNode;
}) {
  // Dentro de outra `Travavel` travada, esta também está.
  const travadoAqui = useContext(Trava) || travado;
  return (
    <Trava value={travadoAqui}>
      {/* `min-w-0`: sem isto o fieldset nunca fica mais estreito que o
          conteúdo. */}
      <fieldset disabled={travado} className="min-w-0">
        <div className={className}>{children}</div>
      </fieldset>
    </Trava>
  );
}
