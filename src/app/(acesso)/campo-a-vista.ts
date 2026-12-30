"use client";

// O PRIMEIRO CAMPO À VISTA AO ABRIR, e nada além do necessário.
//
// O campo que nasce com o foco (`autoFocus`) é levado para a vista pelo
// navegador, do jeito dele: quando o campo está abaixo do pé da tela (celular
// pequeno com a letra grande, ou com um aviso no alto), o navegador o põe no
// meio e rola mais do que precisa. O aviso do alto, que explica por que a
// pessoa está ali, fica cortado ou some.
//
// Aqui a página volta ao começo e desce só o que falta para o campo inteiro
// (o nome dele e a caixa) aparecer: assim fica à vista o máximo do que vem
// antes dele. Um aviso que aparece um instante depois (o das inspeções
// guardadas no aparelho) empurra o campo para baixo: a conta se repete,
// enquanto a pessoa não tocar na tela nem no teclado. Depois disso, quem
// manda na rolagem é ela. O mesmo vale depois de uma recusa (senha errada).

import { type RefObject, useEffect } from "react";

/**
 * Quanto a página desce (a partir do começo) para o campo aparecer inteiro.
 * `topo` e `pe` são do campo, medidos do começo da página. Nunca desce a
 * ponto de esconder o nome do campo, mesmo se ele não couber inteiro.
 */
export function rolagemQueMostraOCampo({
  topo,
  pe,
  alturaDaTela,
  folga,
}: {
  topo: number;
  pe: number;
  alturaDaTela: number;
  folga: number;
}): number {
  const paraOPe = pe + folga - alturaDaTela;
  if (paraOPe <= 0) return 0;
  return Math.max(0, Math.min(paraOPe, topo - folga));
}

/**
 * Quanto a página anda (de onde está) para o campo aparecer inteiro: nada, se
 * ele já está à vista; senão, só o que falta para encostar na borda mais
 * próxima, com a folga. `topo` e `pe` são do campo, medidos da tela. O nome
 * do campo tem a preferência: se os dois não cabem, é ele que aparece.
 */
export function rolagemPorPerto({
  topo,
  pe,
  alturaDaTela,
  folga,
}: {
  topo: number;
  pe: number;
  alturaDaTela: number;
  folga: number;
}): number {
  if (topo < folga) return topo - folga;
  const passa = pe + folga - alturaDaTela;
  if (passa <= 0) return 0;
  return Math.min(passa, topo - folga);
}

// A pessoa mexeu: a rolagem é dela.
const EVENTOS = ["pointerdown", "touchstart", "wheel", "keydown"] as const;

/**
 * Mantém o campo à vista enquanto a página muda de altura acima dele (um
 * aviso que aparece ou que abre devagar), até a pessoa mexer na tela ou no
 * teclado. `comeco` diz de onde a página não pode passar: o que tem de
 * continuar aparecendo acima do campo. Devolve como parar.
 */
function manterAVista(campo: HTMLInputElement, comeco: () => HTMLElement) {
  const acertar = () => {
    const folga = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize,
    );
    const desce = rolagemQueMostraOCampo({
      topo: comeco().getBoundingClientRect().top + window.scrollY,
      pe: campo.getBoundingClientRect().bottom + window.scrollY,
      alturaDaTela: window.innerHeight,
      folga,
    });
    // Na hora, sem deslizar: a conta se repete a cada mudança de altura, e
    // deslizando uma rolagem atropelaria a outra.
    window.scrollTo({ top: desce, behavior: "instant" });
  };
  acertar();
  const medidor = new ResizeObserver(acertar);
  medidor.observe(document.body);
  const largar = () => {
    medidor.disconnect();
    for (const e of EVENTOS) window.removeEventListener(e, largar);
  };
  for (const e of EVENTOS)
    window.addEventListener(e, largar, { passive: true });
  return largar;
}

/**
 * O aviso de erro que vem antes do campo. No Entrar ele fica dentro do
 * formulário; no Convite, acima dele, fora. Sem achar o de fora, a página
 * mostrava o campo e só o fim do aviso: o começo, que diz o que houve, ficava
 * acima da tela.
 */
function avisoAntesDoCampo(
  formulario: HTMLFormElement | null,
  campo: HTMLElement,
) {
  const dentro = formulario?.querySelector<HTMLElement>("[role=alert]");
  if (dentro) return dentro;
  return [...document.querySelectorAll<HTMLElement>("main [role=alert]")]
    .filter(
      (aviso) =>
        aviso.getClientRects().length > 0 &&
        aviso.compareDocumentPosition(campo) & Node.DOCUMENT_POSITION_FOLLOWING,
    )
    .pop();
}

/** O campo de digitar do formulário que está com o foco, se houver. */
function campoComOFoco(formulario: HTMLFormElement | null) {
  const campo = document.activeElement;
  return campo instanceof HTMLInputElement && formulario?.contains(campo)
    ? campo
    : undefined;
}

/**
 * Põe em `formulario` o que `useFocoNoRetorno` devolve, e chame DEPOIS dele
 * (o foco tem de já estar posto). `estado` é o que a ação devolveu.
 *
 * Ao abrir: o campo que nasce com o foco fica à vista, com o máximo do que
 * vem antes dele (o título, o aviso do alto).
 *
 * Na recusa (senha errada): o aviso de erro abre acima dos campos e empurra
 * para baixo o campo que recebeu o foco. A página desce até ele aparecer,
 * sem nunca esconder o começo do aviso: cabendo os dois, aparecem os dois;
 * não cabendo (letra muito grande em tela pequena), fica o aviso inteiro e o
 * campo o mais à vista que der, logo abaixo.
 *
 * Na recusa de um campo (e-mail inválido): não abre aviso no alto, o foco vai
 * para o campo recusado, e o navegador o traz para a vista pela caixa, sem
 * olhar o nome dele, que pode ficar acima da tela. Se o campo (nome e caixa)
 * não está inteiro à vista, a página anda só o que falta; se está, não mexe.
 */
export function useCampoAVista(
  formulario: RefObject<HTMLFormElement | null>,
  estado: { erro?: string; campos?: Record<string, string> },
) {
  useEffect(() => {
    const campo = campoComOFoco(formulario.current);
    if (!campo) return;
    return manterAVista(campo, () => campo.labels?.[0] ?? campo);
  }, [formulario]);

  // `estado` é um objeto novo a cada resposta, mesmo com o texto repetido.
  useEffect(() => {
    if (!estado.erro && !estado.campos) return;
    const campo = campoComOFoco(formulario.current);
    if (!campo) return;
    if (!estado.erro) {
      const rotulo = campo.labels?.[0] ?? campo;
      const anda = rolagemPorPerto({
        topo: rotulo.getBoundingClientRect().top,
        pe: campo.getBoundingClientRect().bottom,
        alturaDaTela: window.innerHeight,
        folga: Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ),
      });
      if (anda !== 0) window.scrollBy({ top: anda, behavior: "instant" });
      return;
    }
    return manterAVista(
      campo,
      () =>
        avisoAntesDoCampo(formulario.current, campo) ??
        campo.labels?.[0] ??
        campo,
    );
  }, [formulario, estado]);
}
