"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { AlertDialog, Dialog } from "radix-ui";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Botao } from "./botao";
import { BotaoIcone } from "./botao-icone";
import { useCamposMexidos } from "./campos-mexidos";
import { cn } from "./cn";
import { TEXTOS_DE_SAIDA } from "./textos-de-saida";

// O tempo de saída da pergunta antes de fechar a janela de trás.
const ESPERA_DA_PERGUNTA = 250;

const JANELA_ABERTA =
  "[role=dialog][data-state=open], [role=alertdialog][data-state=open]";

// Larguras no computador: 448 para confirmar, 512 para formulário (shadcn e
// Documenso) e 768 para detalhe com mais conteúdo (a janela média do cal.com).
const LARGURAS = {
  confirmacao: "sm:max-w-[28rem]",
  formulario: "sm:max-w-lg",
  detalhe: "sm:max-w-3xl",
} as const;

/**
 * Janela por cima da página. Abaixo de 640 é uma FOLHA DE BAIXO: sobe do
 * rodapé, ocupa a largura toda, tem teto de 80% da altura, rola por dentro e
 * traz a alça. De 640 para cima é a janela centrada. `alerta` é para
 * confirmação: não fecha com toque fora e não tem o botão de fechar.
 */
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  texto,
  alerta = false,
  largura = "confirmacao",
  apoio,
  rodape,
  devolverFocoA,
  perguntaAoFechar,
  mudou,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  texto?: string;
  alerta?: boolean;
  largura?: keyof typeof LARGURAS;
  /** Fica ao lado do título: a etiqueta de situação, por exemplo. */
  apoio?: ReactNode;
  /** Os botões. No celular empilham, com o principal em cima. */
  rodape?: ReactNode;
  /** Quem abriu, quando não dá para descobrir sozinho (item de menu). */
  devolverFocoA?: HTMLElement | null;
  /**
   * Janela com formulário: fechar com algo mudado pergunta antes. Vale para o
   * X, o Esc, o toque fora e o botão marcado com `data-fechar`.
   */
  perguntaAoFechar?: keyof typeof TEXTOS_DE_SAIDA;
  /**
   * Quando a janela sabe sozinha se há algo a perder (ordem de uma lista,
   * escolha em dois passos, busca que não conta), ela diz aqui.
   */
  mudou?: boolean;
  children: ReactNode;
}) {
  const campos = useCamposMexidos(aberto);
  const [perguntando, setPerguntando] = useState(false);
  // O que fazer se a pessoa confirmar, e o toque repetido que não pergunta.
  const depois = useRef(() => {});
  const passa = useRef(false);
  const temMudanca = () => mudou ?? campos.mudou();
  const perguntar = (ir: () => void) => {
    depois.current = ir;
    setPerguntando(true);
  };
  // Com o envio a caminho, a gravação segue mesmo com a janela fechada:
  // perguntar "sair sem salvar" prometeria o que não se cumpre. Quem diz que
  // está enviando é o próprio botão (`carregando`).
  const enviando = () =>
    !!perguntaAoFechar &&
    !!janela.current?.querySelector("button[aria-busy=true]");
  const fechar = () => {
    if (enviando()) return;
    if (perguntaAoFechar && temMudanca()) perguntar(aoFechar);
    else aoFechar();
  };
  const P = alerta ? AlertDialog : Dialog;
  const origem = useRef<HTMLElement | null>(null);

  // Layout: roda antes de o Radix levar o foco para dentro da janela.
  useLayoutEffect(() => {
    if (aberto) origem.current = document.activeElement as HTMLElement | null;
  }, [aberto]);

  // O botão que envia desabilita ou some (a senha gerada toma o lugar dele) e
  // o foco cairia atrás da janela. Sem dependências: confere a cada desenho.
  const janela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const foco = document.activeElement;
    if (aberto && (foco === document.body || foco?.matches(":disabled"))) {
      janela.current?.focus();
    }
  });

  const celular =
    typeof window !== "undefined" &&
    window.matchMedia("(width < 40rem)").matches;
  const fora = celular ? { y: "100%" } : { y: 8, opacity: 0 };

  return (
    <P.Root open={aberto} onOpenChange={(v) => !v && fechar()}>
      <AnimatePresence>
        {aberto && (
          <P.Portal forceMount>
            <P.Overlay forceMount asChild>
              <motion.div
                className="fixed inset-0 z-40 bg-veu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.16 } }}
              />
            </P.Overlay>
            <P.Content
              forceMount
              asChild
              {...(texto ? {} : { "aria-describedby": undefined })}
              // O AlertDialog só foca um AlertDialog.Cancel, que não usamos:
              // sem isto o foco fica atrás da janela. Vai para a janela, e
              // não para um botão: um Enter a mais não confirma nada.
              onOpenAutoFocus={
                alerta
                  ? (e) => {
                      e.preventDefault();
                      (e.currentTarget as HTMLElement).focus();
                    }
                  : undefined
              }
              onCloseAutoFocus={(e) => {
                // Outra janela tomou o lugar desta (a confirmação dentro de
                // Mudar cargo): devolver o foco o levaria para trás dela.
                // A exceção é a pergunta de "sair sem salvar", que devolve o
                // foco a um campo da janela que continua aberta.
                const alvo = devolverFocoA ?? origem.current;
                const abertas = [...document.querySelectorAll(JANELA_ABERTA)];
                const alvoNaAberta = abertas.some((j) => j.contains(alvo));
                if (abertas.length > 0 && !alvoNaAberta) {
                  e.preventDefault();
                  return;
                }
                if (alvo?.isConnected) {
                  e.preventDefault();
                  alvo.focus();
                }
              }}
            >
              <motion.div
                ref={janela}
                data-janela
                // O valor de antes é anotado quando a pessoa chega ao campo.
                onFocusCapture={campos.anotar}
                onKeyDownCapture={campos.anotar}
                onPointerDownCapture={campos.anotar}
                onClickCapture={(e) => {
                  const botao = (e.target as Element).closest<HTMLElement>(
                    "[data-fechar]",
                  );
                  if (passa.current) {
                    passa.current = false;
                    return;
                  }
                  if (!botao || !perguntaAoFechar) return;
                  const preso = enviando();
                  if (!preso && !temMudanca()) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (preso) return;
                  // O botão nem sempre fecha a janela: às vezes volta um passo.
                  perguntar(() => {
                    passa.current = true;
                    botao.click();
                    // Botão que não reagiu não deixa o passe armado.
                    passa.current = false;
                  });
                }}
                className={cn(
                  // Quem rola é só o miolo: o título, o botão de fechar e o
                  // rodapé ficam presos.
                  "fixed inset-x-0 bottom-0 z-40 flex max-h-[80dvh] w-full flex-col gap-4 rounded-t-cartao border-t border-borda bg-tela px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] text-leitura text-tinta shadow-cartao outline-none",
                  "sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[calc(100%-2rem)] sm:w-[calc(100%-2rem)] sm:rounded-cartao sm:border sm:p-6",
                  LARGURAS[largura],
                )}
                initial={fora}
                animate={{ y: 0, opacity: 1 }}
                exit={{ ...fora, transition: { duration: 0.16 } }}
              >
                {/* A alça da folha: 48 por 4, como a do Dub. */}
                <span
                  aria-hidden="true"
                  data-alca
                  className="mx-auto h-1 w-12 shrink-0 rounded-full bg-borda sm:hidden"
                />
                {/* O recuo à direita guarda o lugar do botão de fechar. */}
                <div
                  className={cn("shrink-0 wrap-anywhere", !alerta && "pr-12")}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <P.Title className="text-subtitulo">{titulo}</P.Title>
                    {apoio}
                  </div>
                  {texto && (
                    <P.Description className="mt-2 text-leitura text-apoio">
                      {texto}
                    </P.Description>
                  )}
                </div>
                {/* Margem negativa e recuo iguais: a barra de rolagem encosta
                    na borda da janela e o conteúdo continua no recuo (16 no
                    celular, 24 no computador). Em cima e embaixo, 4, para o
                    contorno de foco de um campo não ser cortado. */}
                <div className="-mx-4 -my-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-4 py-1 sm:-mx-6 sm:px-6">
                  {children}
                </div>
                {rodape && (
                  <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    {rodape}
                  </div>
                )}
                {!alerta && (
                  <Dialog.Close asChild>
                    <BotaoIcone
                      aria-label="Fechar"
                      title="Fechar"
                      className="absolute top-3 right-2 sm:top-4 sm:right-4"
                    >
                      <X aria-hidden="true" />
                    </BotaoIcone>
                  </Dialog.Close>
                )}
              </motion.div>
            </P.Content>
          </P.Portal>
        )}
      </AnimatePresence>
      {perguntaAoFechar && (
        <Dialogo
          alerta
          aberto={aberto && perguntando}
          aoFechar={() => setPerguntando(false)}
          titulo={TEXTOS_DE_SAIDA[perguntaAoFechar].titulo}
          texto={TEXTOS_DE_SAIDA[perguntaAoFechar].texto}
        >
          <BotoesDoDialogo>
            <Botao
              tamanho="grande"
              onClick={() => {
                setPerguntando(false);
                // Primeiro a pergunta sai e devolve o foco à janela; só então
                // esta fecha, como num fechar comum, e o foco volta a quem a
                // abriu.
                setTimeout(() => depois.current(), ESPERA_DA_PERGUNTA);
              }}
            >
              {TEXTOS_DE_SAIDA[perguntaAoFechar].sair}
            </Botao>
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={() => setPerguntando(false)}
            >
              Continuar aqui
            </Botao>
          </BotoesDoDialogo>
        </Dialogo>
      )}
    </P.Root>
  );
}

/** Botões do diálogo: largura toda, o primário em cima. Entre eles: 8. */
export function BotoesDoDialogo({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-2">{children}</div>;
}
