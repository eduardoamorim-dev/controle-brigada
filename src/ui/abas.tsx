"use client";

import { Tabs, Text } from "@radix-ui/themes";
import { type ReactNode, useEffect, useRef } from "react";

// Quanto a faixa rola além da aba aberta: o tamanho do esmaecido da ponta
// (2,5 rem em radix.css), para ele não cair em cima do nome dela.
const FOLGA = 40;

/**
 * Abas em linha, do Radix Themes: os nomes lado a lado, uma linha embaixo e
 * um traço na aba aberta. Entre a lista de abas e o conteúdo: 16.
 */
export function Abas({
  inicial,
  valor,
  aoMudar,
  soAoEscolher = false,
  children,
}: {
  inicial?: string;
  /** Com `valor` e `aoMudar`, a aba é um filtro que a tela guarda. */
  valor?: string;
  aoMudar?: (valor: string) => void;
  /**
   * A aba só troca com toque, Enter ou espaço, e não por receber o foco: para
   * quando a troca pode ser recusada e o foco volta à aba tocada.
   */
  soAoEscolher?: boolean;
  children: ReactNode;
}) {
  return (
    <Tabs.Root
      defaultValue={inicial}
      value={valor}
      onValueChange={aoMudar}
      activationMode={soAoEscolher ? "manual" : "automatic"}
    >
      {children}
    </Tabs.Root>
  );
}

/**
 * A fileira das abas, com a altura do controle (40; 36 na compacta; 48 no
 * toque): a altura vem da medida do arquivo de ajuste. Abas que não cabem
 * rolam de lado dentro da fileira; a página nunca rola de lado.
 *
 * A aba aberta fica sempre inteira à vista: ao abrir a tela, ao trocar de aba
 * e ao mudar a largura, a fileira rola até ela. E a ponta em que há mais abas
 * escondidas esmaece (`data-mais-antes`, `data-mais-depois`), para a pessoa
 * saber que a fileira continua, já que não há barra de rolagem à vista.
 *
 * ANTES DE A PÁGINA RESPONDER quem faz as duas coisas é o CSS (radix.css), pela
 * marca `data-nascendo`: sem isto a fileira nascia no começo e só rolava até a
 * aba aberta depois de carregar. A marca sai no primeiro efeito, e daí em
 * diante vale a conta daqui.
 */
export function ListaDeAbas({
  rotulo,
  children,
}: {
  /** O que as abas separam, para quem não vê. */
  rotulo: string;
  children: ReactNode;
}) {
  const fileira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = fileira.current;
    if (!el) return;
    const marcar = () => {
      el.toggleAttribute("data-mais-antes", el.scrollLeft > 1);
      el.toggleAttribute(
        "data-mais-depois",
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      );
    };
    const mostrar = () => {
      const aberta = el.querySelector("[role=tab][data-state=active]");
      if (aberta) {
        const a = aberta.getBoundingClientRect();
        const f = el.getBoundingClientRect();
        // Mexe só na rolagem da fileira: `scrollIntoView` rolaria a página.
        if (a.left < f.left) el.scrollLeft -= f.left - a.left + FOLGA;
        else if (a.right > f.right) el.scrollLeft += a.right - f.right + FOLGA;
      }
      marcar();
    };
    // O CSS já deixou a fileira na aba aberta, pela mesma regra daqui. Para a
    // tela carregada não depender dele (há navegador em que ele não vale, e
    // uma aba mais larga que a fileira ele encaixa de outro jeito), a fileira
    // volta ao começo, sem o encaixe, e a conta daqui é refeita: quando as
    // duas contas dão no mesmo lugar, nada se mexe.
    if (el.hasAttribute("data-nascendo")) {
      el.removeAttribute("data-nascendo");
      el.scrollLeft = 0;
    }
    mostrar();
    // A aba aberta muda por clique, teclado ou endereço: quem avisa é a marca
    // `data-state` que o Radix põe nela.
    const troca = new MutationObserver(mostrar);
    troca.observe(el, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-state"],
    });
    const largura = new ResizeObserver(mostrar);
    largura.observe(el);
    el.addEventListener("scroll", marcar, { passive: true });
    return () => {
      troca.disconnect();
      largura.disconnect();
      el.removeEventListener("scroll", marcar);
    };
  }, []);

  return (
    <Tabs.List
      ref={fileira}
      aria-label={rotulo}
      data-abas
      data-nascendo=""
      size="2"
    >
      {children}
    </Tabs.List>
  );
}

export function Aba({
  valor,
  conta,
  children,
}: {
  valor: string;
  /** Quantos itens há na aba; aparece ao lado do nome. */
  conta?: number;
  children: ReactNode;
}) {
  return (
    <Tabs.Trigger value={valor}>
      {children}
      {conta === undefined ? null : (
        <Text color="gray" ml="2" className="tabular-nums">
          {conta}
        </Text>
      )}
    </Tabs.Trigger>
  );
}

export function PainelDeAba({
  valor,
  semPapel = false,
  children,
}: {
  valor: string;
  /**
   * Para quando a fileira está escondida e outro controle faz o papel dela: a
   * caixa deixa de ser "painel da aba" (sem nome e fora do Tab), sem que o
   * conteúdo seja desenhado de novo.
   */
  semPapel?: boolean;
  children: ReactNode;
}) {
  return (
    <Tabs.Content
      value={valor}
      {...(semPapel && {
        role: undefined,
        tabIndex: undefined,
        "aria-labelledby": undefined,
      })}
    >
      {/* O vão é desta caixa, e não da aba: a aba fechada some inteira. */}
      <div className="flex flex-col gap-4 pt-4 md:gap-6">{children}</div>
    </Tabs.Content>
  );
}
