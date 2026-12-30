"use client";

import { Callout } from "@radix-ui/themes";
import { CircleAlert, CircleCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { proximaVez, type Vez } from "./vez-do-aviso";

// Os dois estados do aviso, com nome. O nome chega em `onAnimationComplete`
// e diz qual animação acabou: a de abrir ou a de fechar.
const ABRIR_E_FECHAR = {
  fechado: { opacity: 0, height: 0 },
  aberto: { opacity: 1, height: "auto" },
} as const;

/**
 * Traz o aviso para a parte visível de quem o rola (o miolo de uma janela ou
 * a página). Com o botão de enviar no rodapé da janela, o erro pode abrir
 * abaixo da dobra, ou acima dela para quem rolou a lista: sem isto, o botão
 * parece não ter feito nada.
 *
 * `nearest` rola só o que falta: aviso que já está à vista não mexe em nada, e
 * o que está fora encosta na borda mais próxima, sem centralizar. Quem pediu
 * menos movimento ao sistema recebe o salto direto, sem deslizar.
 *
 * O campo em que a pessoa está digitando não sai da vista por causa do aviso:
 * a rolagem para onde o campo encostaria na borda. Cabendo os dois, aparecem
 * os dois; não cabendo, fica o campo, e o aviso chega o mais perto que der.
 * Devolve `true` quando o aviso não ficou inteiro à vista por isso.
 */
function trazerParaAVista(aviso: HTMLElement) {
  const semMovimento = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const behavior = semMovimento ? "auto" : "smooth";
  const campo = document.activeElement;
  const quemRola = quemRolaO(aviso);
  // A vista de quem rola: a caixa dele, ou a tela, quando é a página. Tira
  // a folga de rolagem, como o `scrollIntoView` faz: na página ela guarda o
  // lugar das barras presas em cima e embaixo.
  const daPagina = quemRola === document.scrollingElement;
  const caixa = quemRola.getBoundingClientRect();
  const estilo = getComputedStyle(quemRola);
  const folga = (valor: string) => Number.parseFloat(valor) || 0;
  const vista = {
    top: (daPagina ? 0 : caixa.top) + folga(estilo.scrollPaddingTop),
    bottom:
      (daPagina ? window.innerHeight : caixa.bottom) -
      folga(estilo.scrollPaddingBottom),
  };
  const c = campo?.getBoundingClientRect();
  // O aviso que abre ACIMA do campo o empurra para baixo, às vezes para fora
  // da tela (a senha, em Entrar, na tela pequena com a letra grande). Cabendo
  // os dois na vista, a rolagem leva os dois: o que falta para o conjunto
  // encostar na borda mais próxima.
  if (c && campo?.matches(CAMPO_DE_DIGITAR) && quemRola.contains(campo)) {
    const a = aviso.getBoundingClientRect();
    const topo = Math.min(a.top, c.top);
    const pe = Math.max(a.bottom, c.bottom);
    if (pe - topo <= vista.bottom - vista.top) {
      const rola =
        topo < vista.top
          ? topo - vista.top
          : pe > vista.bottom
            ? pe - vista.bottom
            : 0;
      if (rola !== 0) quemRola.scrollBy({ top: rola, behavior });
      return false;
    }
  }
  // Não cabendo os dois: só segura a rolagem um campo de digitar, que role
  // junto com o aviso e esteja inteiro à vista. Botão com o foco não segura: ali a pessoa não
  // perde o que digita, e o aviso é a resposta ao toque dela.
  if (
    !c ||
    !campo?.matches(CAMPO_DE_DIGITAR) ||
    !quemRola.contains(campo) ||
    c.top < vista.top ||
    c.bottom > vista.bottom
  ) {
    aviso.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
    return false;
  }
  // O quanto o `nearest` rolaria: só o que falta para o aviso encostar na
  // borda mais próxima (positivo desce a rolagem, e o conteúdo sobe).
  const a = aviso.getBoundingClientRect();
  const pedido =
    a.top < vista.top
      ? a.top - vista.top
      : a.bottom > vista.bottom
        ? a.bottom - vista.bottom
        : 0;
  // E até onde dá para ir sem o campo passar da borda.
  const rola =
    pedido > 0
      ? Math.min(pedido, c.top - vista.top)
      : Math.max(pedido, c.bottom - vista.bottom);
  if (rola !== 0) quemRola.scrollBy({ top: rola, behavior });
  return rola !== pedido;
}

// Onde se digita. Caixa de marcar, botão e link ficam de fora.
const CAMPO_DE_DIGITAR =
  "textarea, select, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=file])";

/** O antepassado que rola na vertical; sem nenhum, a página. */
function quemRolaO(no: HTMLElement): Element {
  for (let pai = no.parentElement; pai; pai = pai.parentElement) {
    const rolagem = getComputedStyle(pai).overflowY;
    if (
      (rolagem === "auto" || rolagem === "scroll") &&
      pai.scrollHeight > pai.clientHeight
    ) {
      return pai;
    }
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Mensagem de erro de um formulário. Abre empurrando o conteúdo, sem pular, e
 * se traz à vista quando aparece e a cada recusa nova.
 */
export function AvisoDeErro({
  mensagem,
  resposta,
}: {
  mensagem?: string;
  /**
   * O estado devolvido pela ação. Passe quando a mensagem fica na tela durante
   * o reenvio: sem isto, a mesma recusa de novo não é anunciada.
   */
  resposta?: unknown;
}) {
  const [antes, setVez] = useState<Vez>({ vez: 0 });
  const vista = proximaVez(antes, mensagem, resposta);
  if (vista !== antes) setVez(vista);
  // O aviso que está na tela agora. Na recusa repetida há dois nós por um
  // instante (o velho fechando, o novo abrindo); este guarda sempre o novo.
  const aviso = useRef<HTMLDivElement | null>(null);
  // Espera um quadro: os formulários devolvem o foco ao campo ou ao botão
  // num `requestAnimationFrame`, e um `focus()` que caia depois da rolagem
  // suave a cancela no meio. Um quadro adiante, o foco já foi posto.
  const mostrar = () =>
    requestAnimationFrame(() => {
      if (!aviso.current?.isConnected) return;
      const campo = document.activeElement;
      // O campo segurou a rolagem: quando a pessoa sair dele, o aviso tenta
      // de novo. Sem isto, quem digita num campo longe do aviso nunca o via.
      if (trazerParaAVista(aviso.current)) {
        campo?.addEventListener("blur", mostrar, { once: true });
      }
    });

  return (
    // Quando o aviso velho termina de sair, o novo muda de lugar (sobe a
    // altura que o velho ocupava): confere de novo se ficou à vista.
    <AnimatePresence initial={false} onExitComplete={mostrar}>
      {mensagem && (
        <motion.div
          // Cada recusa é um nó novo (a `key` muda), então a animação de
          // abrir roda de novo e o aviso se traz à vista de novo.
          key={vista.vez}
          // Só guarda quando o nó nasce. O React avisa também quando o nó
          // velho sai (com `null`), e isso apagaria o novo.
          ref={(no) => {
            if (no) aviso.current = no;
          }}
          role="alert"
          variants={ABRIR_E_FECHAR}
          initial="fechado"
          animate="aberto"
          exit="fechado"
          // Só no fim de abrir: antes disso o aviso ainda não tem a altura
          // toda e a rolagem pararia no meio dele. No fim de fechar não há
          // o que mostrar.
          onAnimationComplete={(qual) => {
            if (qual === "aberto") mostrar();
          }}
          // `shrink-0`: o miolo da janela é uma coluna flexível que rola. Um
          // filho com `overflow-hidden` pode ser encolhido até sumir, e era o
          // que acontecia quando o formulário enchia a janela: o aviso abria
          // com altura zero em vez de fazer o miolo rolar.
          className="shrink-0 overflow-hidden"
        >
          {/* O `Callout` do Radix Themes, com o texto na letra de leitura. */}
          <Callout.Root color="red" size="2" variant="soft">
            <Callout.Icon>
              <CircleAlert className="size-5" aria-hidden="true" />
            </Callout.Icon>
            <Callout.Text size="3" className="min-w-0 wrap-anywhere">
              {mensagem}
            </Callout.Text>
          </Callout.Root>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Confirmação de algo que foi feito. É anunciada sem interromper. */
export function AvisoDeSucesso({
  mensagem,
  ref,
}: {
  mensagem?: string;
  /** Para a tela levar o foco ao aviso depois de um envio. */
  ref?: React.Ref<HTMLOutputElement>;
}) {
  // A região fica sempre no HTML: leitor de tela só anuncia o que muda
  // dentro de uma região que já existia.
  return (
    <output
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      className="block rounded-controle empty:absolute"
    >
      <AnimatePresence initial={false}>
        {mensagem && (
          <motion.div
            key={mensagem}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <Callout.Root color="green" size="2" variant="soft">
              <Callout.Icon>
                <CircleCheck className="size-5" aria-hidden="true" />
              </Callout.Icon>
              <Callout.Text size="3" className="min-w-0 wrap-anywhere">
                {mensagem}
              </Callout.Text>
            </Callout.Root>
          </motion.div>
        )}
      </AnimatePresence>
    </output>
  );
}
