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
 */
function trazerParaAVista(aviso: HTMLElement) {
  const semMovimento = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  aviso.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: semMovimento ? "auto" : "smooth",
  });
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
      if (aviso.current?.isConnected) trazerParaAVista(aviso.current);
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
