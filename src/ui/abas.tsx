"use client";

import { Tabs, Text } from "@radix-ui/themes";
import { type ReactNode, useEffect, useRef } from "react";

// Quanto a faixa rola além da aba aberta, para sobrar lugar para o esmaecido
// da ponta ao lado dela.
const FOLGA = 40;
// O esmaecido inteiro, em rem (o mesmo número está em radix.css): com a letra
// maior no navegador ele cresce junto, e a folga, que é em px, não.
const ESMAECIDO_EM_REM = 2.5;
// O menor esmaecido de uma ponta com abas escondidas, mesmo com a aba aberta
// encostada nela: sem nenhum, a fileira parecia completa.
const MINIMO_EM_REM = 1.25;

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
 * O esmaecido encolhe para não cair sobre a aba aberta: fica do tamanho do
 * espaço entre a ponta da fileira e a aba (`--esmaece-antes`,
 * `--esmaece-depois`). Com a letra grande ele passava da folga e apagava a
 * primeira ou a última letra do nome da aba aberta. Mas não encolhe abaixo da
 * metade: com a aba encostada na ponta ainda sobra um aviso de que há abas
 * escondidas daquele lado, e a letra da ponta perde só um pouco de força.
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
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const inteiro = ESMAECIDO_EM_REM * rem;
      const minimo = MINIMO_EM_REM * rem;
      // Quanto cabe de esmaecido em cada ponta sem tocar a aba aberta, nunca
      // menos que o mínimo. Com a aba toda fora da vista (a pessoa rolou para
      // longe) não há nome a proteger, e ele fica inteiro.
      let antes = inteiro;
      let depois = inteiro;
      const aberta = el.querySelector("[role=tab][data-state=active]");
      if (aberta) {
        const a = aberta.getBoundingClientRect();
        const f = el.getBoundingClientRect();
        if (a.right > f.left && a.left < f.right) {
          antes = Math.min(inteiro, Math.max(minimo, a.left - f.left));
          depois = Math.min(inteiro, Math.max(minimo, f.right - a.right));
        }
      }
      if (el.scrollLeft <= 1) antes = 0;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 1) depois = 0;
      // Pixel inteiro: em meio pixel a emenda dos pedaços da máscara deixa um
      // risco claro por cima do nome.
      antes = Math.floor(antes);
      depois = Math.floor(depois);
      // A máscara vale em toda fileira que rola, mesmo sem esmaecer nada
      // (aba larga encostada nas duas pontas): é como o CSS a põe antes de a
      // página responder, e pôr ou tirar a máscara muda o desenho das letras.
      el.toggleAttribute("data-rola", el.scrollWidth > el.clientWidth + 1);
      // Menos de 1 px de esmaecido é sobra de medida quebrada, e não aviso.
      el.toggleAttribute("data-mais-antes", antes >= 1);
      el.toggleAttribute("data-mais-depois", depois >= 1);
      el.style.setProperty("--esmaece-antes", `${antes >= 1 ? antes : 0}px`);
      el.style.setProperty("--esmaece-depois", `${depois >= 1 ? depois : 0}px`);
    };
    const mostrar = () => {
      const aberta = el.querySelector("[role=tab][data-state=active]");
      if (aberta) {
        const a = aberta.getBoundingClientRect();
        const f = el.getBoundingClientRect();
        // Mexe só na rolagem da fileira: `scrollIntoView` rolaria a página.
        if (a.width + FOLGA > f.width) {
          // A aba e a folga não cabem na fileira (nome comprido com letra
          // grande): a aba para encostada na esquerda, com o começo do nome à
          // vista. A conta de baixo punha a folga de um lado, a aba passava
          // do outro, e na rodada seguinte a fileira recuava 40 e escondia o
          // fim do nome. O meio ponto é a sobra de medida quebrada: sem ele a
          // aba já encostada contava como "fora" e a fileira não parava.
          const fora = a.left < f.left - 0.5 || a.right > f.right + 0.5;
          if (fora) el.scrollLeft += a.left - f.left;
        } else if (a.left < f.left) el.scrollLeft -= f.left - a.left + FOLGA;
        else if (a.right > f.right) el.scrollLeft += a.right - f.right + FOLGA;
      }
      marcar();
    };
    // O CSS já deixou a fileira na aba aberta, pela mesma regra daqui: sai só
    // a marca, e a conta daqui parte de onde a fileira está. Não se volta ao
    // começo: quem rolou a fileira antes de a página responder perdia o
    // lugar, mesmo com a aba aberta ainda inteira à vista.
    el.removeAttribute("data-nascendo");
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
