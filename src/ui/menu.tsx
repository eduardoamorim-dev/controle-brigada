"use client";

import { DropdownMenu } from "@radix-ui/themes";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { useAbertoNaPagina } from "./aberto-na-pagina";
import { naoAbrirTravado } from "./travavel";

/** Aceita o foco agora: está no documento, aparece e não está desabilitado. */
function aceitaFoco(e: HTMLElement | null | undefined): e is HTMLElement {
  return (
    !!e &&
    e.isConnected &&
    !e.matches(":disabled") &&
    e.getClientRects().length > 0 &&
    getComputedStyle(e).visibility !== "hidden"
  );
}

// O nome pelo qual a pessoa conhece um controle: o rótulo ou o texto.
const nomeDe = (e: HTMLElement) =>
  (e.getAttribute("aria-label") ?? e.textContent ?? "")
    .trim()
    .replace(/\s+/g, " ");

// As partes da página em que um botão pode ter um par.
const REGIOES = "main, nav, header, footer, aside";

/** Os botões com o mesmo nome de `botao` que estão à vista, fora ele mesmo. */
function iguaisA(botao: HTMLElement, regiao: Element): HTMLElement[] {
  const nome = nomeDe(botao);
  if (!nome) return [];
  return [...regiao.querySelectorAll<HTMLElement>("button")].filter(
    (e) =>
      e !== botao &&
      nomeDe(e) === nome &&
      aceitaFoco(e) &&
      !e.closest("[role=dialog], [role=alertdialog], [role=menu]"),
  );
}

// O que o menu anota ao abrir, para achar o par do botão ao fechar.
type AoAbrir = { regiao: Element | null; largura: number; unico: boolean };

/**
 * O PAR do botão que abriu o menu. As listas têm duas formas (tabela e
 * linhas) e trocam de uma para a outra quando a largura muda: girar o
 * aparelho com o menu aberto tira da tela o "⋯" que o abriu, e o foco
 * devolvido a ele caía no corpo da página. O par é o botão com o mesmo nome
 * ("Mais ações de Matriz") que está à vista depois da troca, na mesma parte
 * da página. Só vale com TRÊS provas de que é o mesmo botão em outra forma:
 * a largura mudou com o menu aberto; o nome era único ao abrir; e é único de
 * novo ao fechar. Sem a primeira, o botão sumiu por outro motivo (o item foi
 * arquivado), e o único de mesmo nome que sobrou é de OUTRO item. Foco no
 * item errado é pior que foco no começo da página. É a mesma regra da janela
 * (`dialogo.tsx`).
 */
function parDe(botao: HTMLElement | null, aoAbrir: AoAbrir) {
  const { regiao, largura, unico } = aoAbrir;
  if (!botao || !unico || !regiao?.isConnected) return null;
  if (window.innerWidth === largura) return null;
  const iguais = iguaisA(botao, regiao);
  return iguais.length === 1 ? iguais[0] : null;
}

/**
 * Menu que abre a partir de um botão: o DropdownMenu do Radix Themes.
 * `gatilho` precisa ser um <button>. A altura do item (a do controle), a
 * letra de 16 e as larguras vêm do arquivo de ajuste.
 */
export function Menu({
  gatilho,
  lado,
  children,
}: {
  gatilho: ReactNode;
  /** De que lado do botão o menu abre; o padrão é embaixo. */
  lado?: "top";
  children: ReactNode;
}) {
  const [aberto, setAberto] = useAbertoNaPagina();
  // O botão que abre. Guardado à parte: quando o menu sai do documento, a
  // referência comum já foi esvaziada, e é aí que ele faz falta.
  const botao = useRef<HTMLElement | null>(null);
  const guardar = useCallback((e: HTMLButtonElement | null) => {
    if (e) botao.current = e;
  }, []);
  // Anotado ao abrir: a parte da página em que o botão estava (fora do
  // documento ele já não sabe dizer), a largura da tela e se o nome dele era
  // único ali.
  const aoAbrir = useRef<AoAbrir>({ regiao: null, largura: 0, unico: false });
  const estaAberto = useRef(aberto);
  estaAberto.current = aberto;

  // A LISTA TROCOU DE FORMA COM O MENU ABERTO. Quando a forma antiga sai do
  // documento, o menu sai junto, sem passar pelo fechar: o foco, que estava
  // num item, caía no corpo da página. Aqui ele vai para o par do botão. Só
  // se o foco se perdeu, e sem rolar a página: ninguém pediu para fechar.
  // O prazo dá tempo de a forma nova estar no documento.
  useEffect(
    () => () => {
      if (!estaAberto.current) return;
      setTimeout(() => {
        if (document.activeElement !== document.body) return;
        parDe(botao.current, aoAbrir.current)?.focus({ preventScroll: true });
      });
    },
    [],
  );

  return (
    <DropdownMenu.Root
      open={aberto}
      onOpenChange={(v) => {
        if (v) {
          const regiao = botao.current?.closest(REGIOES) ?? null;
          aoAbrir.current = {
            regiao,
            largura: window.innerWidth,
            unico:
              !!botao.current &&
              !!regiao &&
              iguaisA(botao.current, regiao).length === 0,
          };
        }
        setAberto(v);
      }}
    >
      {/* O menu abre ao apertar o ponteiro, e isso chega até a um botão
          travado pelo grupo em volta: travado, não abre. */}
      <DropdownMenu.Trigger ref={guardar} onPointerDown={naoAbrirTravado}>
        {gatilho}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        // O botão que abriu está escondido (a lista trocou de forma e a
        // antiga continua no documento): o foco vai para o par dele. Com o
        // botão à vista, nada muda: quem devolve o foco é o Radix. Vale para
        // o Esc e para o toque fora, como a devolução do Radix.
        onCloseAutoFocus={(e) => {
          if (aceitaFoco(botao.current)) return;
          const par = parDe(botao.current, aoAbrir.current);
          if (!par) return;
          e.preventDefault();
          par.focus();
        }}
        // `soft`: o item sob o ponteiro ganha um fundo leve, e não a tinta
        // cheia, que em menu de ações pesa demais.
        variant="soft"
        size="2"
        align="end"
        side={lado}
        sideOffset={8}
        collisionPadding={8}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export function SeparadorDoMenu() {
  return <DropdownMenu.Separator />;
}

export function ItemDoMenu(props: ComponentProps<typeof DropdownMenu.Item>) {
  return <DropdownMenu.Item {...props} />;
}
