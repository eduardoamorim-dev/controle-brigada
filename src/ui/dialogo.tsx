"use client";

import { AlertDialog, Dialog, Flex } from "@radix-ui/themes";
import { X } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Botao } from "./botao";
import { BotaoIcone } from "./botao-icone";
import { useCamposMexidos } from "./campos-mexidos";
import { cn } from "./cn";
import { janelasAbertas } from "./janelas-abertas";
import { useSegurarVoltarDaJanela } from "./segurar-saida";
import { TEXTOS_DE_SAIDA } from "./textos-de-saida";

// O tempo de saída da pergunta antes de fechar a janela de trás.
const ESPERA_DA_PERGUNTA = 250;

// Depois deste tempo seguido enviando, a janela deixa a pessoa sair: a
// resposta pode não vir nunca.
const ESPERA_DO_ENVIO = 15_000;
// O primeiro foco é do Radix, logo depois de a janela aparecer. Passado este
// tempo sem foco nenhum, a própria janela o recebe.
const ESPERA_DO_PRIMEIRO_FOCO = 500;
// Folga para o endereço sem a janela valer antes de recarregar.
const ANTES_DE_RECARREGAR = 300;

// Verdadeiro dentro de uma janela cujo envio passou do tempo.
const EnvioDemorado = createContext(false);

// Onde o miolo tem os botões, o aviso de demora mora junto, acima deles.
const AvisoNoMiolo = createContext<
  { texto: string; assumir: () => () => void } | undefined
>(undefined);

// Larguras no computador: 448 para confirmar, 512 para formulário (shadcn e
// Documenso) e 768 para detalhe com mais conteúdo (a janela média do cal.com).
const LARGURAS = {
  confirmacao: "28rem",
  formulario: "32rem",
  detalhe: "48rem",
} as const;

// Campos em que o Tab anda por partes antes de sair (dia, mês, ano, hora).
const DE_VARIAS_PARTES =
  "input:is([type=date], [type=time], [type=datetime-local], [type=month], [type=week])";

/**
 * As paradas do Tab dentro da janela, na ordem do documento: o que aceita
 * foco pelo teclado, está habilitado e aparece. É a mesma conta da trava do
 * Radix, que não a empresta.
 */
function paradasDoTab(janela: HTMLElement): HTMLElement[] {
  return [...janela.querySelectorAll<HTMLElement>("*")].filter(
    (e) =>
      e.tabIndex >= 0 &&
      !e.matches(":disabled, input[type=hidden]") &&
      e.getClientRects().length > 0 &&
      getComputedStyle(e).visibility !== "hidden",
  );
}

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

/**
 * Os controles do mesmo tipo e com o mesmo nome de `alvo` que estão à vista
 * numa parte da página, fora ele mesmo. Não conta o que está em janela ou
 * menu: a que fecha ainda está no documento, e o botão que grava costuma ter
 * o nome do que a abriu.
 */
function iguaisA(alvo: HTMLElement, regiao: Element): HTMLElement[] {
  const nome = nomeDe(alvo);
  if (!nome) return [];
  return [...regiao.querySelectorAll<HTMLElement>(alvo.tagName)].filter(
    (e) =>
      e !== alvo &&
      nomeDe(e) === nome &&
      aceitaFoco(e) &&
      !e.closest("[role=dialog], [role=alertdialog], [role=menu]"),
  );
}

// As partes da página em que um controle pode ter um par.
const REGIOES = "main, nav, header, footer, aside";

/**
 * Janela por cima da página. Abaixo de 640 é uma FOLHA DE BAIXO: sobe do
 * rodapé, ocupa a largura toda, tem teto de 80% da altura, rola por dentro e
 * traz a alça. De 640 para cima é a janela centrada. `alerta` é para
 * confirmação: não fecha com toque fora e não tem o botão de fechar.
 *
 * O miolo é o Dialog (ou AlertDialog) do Radix Themes. A folha de baixo, o
 * teto de altura e o miolo que rola não existem nele: estão no arquivo de
 * ajuste (`src/app/radix.css`), presos à marca `data-janela`.
 */
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  texto,
  descritaPor,
  alerta = false,
  largura = "confirmacao",
  apoio,
  menu,
  rodape,
  devolverFocoA,
  focoNaMoldura = false,
  perguntaAoFechar,
  mudou,
  travaNoEnvio = false,
  avisoDeDemora = "Ainda estamos salvando. Se fechar, confira depois se gravou.",
  pedirSaida = false,
  seguraAba = false,
  aoResponder,
  perguntaDeSaida = false,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  texto?: string;
  /**
   * O id de um texto do miolo que descreve a janela, para quando a frase não
   * cabe no cabeçalho (que é preso) e por isso não vem em `texto`. Com
   * `texto`, vale ele.
   */
  descritaPor?: string;
  alerta?: boolean;
  largura?: keyof typeof LARGURAS;
  /** Fica ao lado do título: a etiqueta de situação, por exemplo. */
  apoio?: ReactNode;
  /** O "⋯" da janela: fica no canto, na mesma linha do botão de fechar. */
  menu?: ReactNode;
  /** Os botões. No celular empilham, com o principal em cima. */
  rodape?: ReactNode;
  /** Quem abriu, quando não dá para descobrir sozinho (item de menu). */
  devolverFocoA?: HTMLElement | null;
  /**
   * A janela abre com o foco nela mesma, e não no primeiro controle. É para
   * quando o primeiro controle GRAVA sem perguntar (o "Voltar ao uso" de um
   * equipamento retirado): quem abre com Enter e segura a tecla, ou a aperta
   * duas vezes, gravaria sem querer. Na moldura, o Enter a mais não faz nada.
   */
  focoNaMoldura?: boolean;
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
  /**
   * Confirmação que grava: enquanto envia, não fecha. Janela com
   * `perguntaAoFechar` já é assim.
   */
  travaNoEnvio?: boolean;
  /** Para o envio em que não há o que conferir depois (senha, arquivo). */
  avisoDeDemora?: string;
  /** Pergunta a pedido da tela (o "voltar" do navegador), sem toque algum. */
  pedirSaida?: boolean;
  /**
   * Há algo que só esta tela tem (uma senha): recarregar ou fechar a aba
   * pede a confirmação do navegador.
   */
  seguraAba?: boolean;
  /** A pergunta de `pedirSaida` saiu da tela, com qualquer resposta. */
  aoResponder?: () => void;
  /**
   * Esta janela É a pergunta de "sair sem salvar" (a da própria peça, ou a
   * que uma tela monta à mão): o voltar do navegador não a fecha. Quem
   * responde pelo voltar é a janela ou a tela que perguntou.
   */
  perguntaDeSaida?: boolean;
  children: ReactNode;
}) {
  const campos = useCamposMexidos(aberto);
  const [perguntando, setPerguntando] = useState(false);
  // O que fazer se a pessoa confirmar, e o toque repetido que não pergunta.
  const depois = useRef(() => {});
  const passa = useRef(false);
  const temMudanca = () => mudou ?? campos.mudou();
  // Onde o foco estava ao perguntar: para lá volta quem escolhe continuar.
  const [voltarA, setVoltarA] = useState<HTMLElement | null>(null);
  // Depois do toque fora o foco cai no corpo da página: então vale o último
  // lugar da janela em que ele esteve, para o que se digita não se perder.
  const ultimo = useRef<HTMLElement | null>(null);
  // A última coisa que a pessoa fez na janela foi apertar Tab.
  const porTab = useRef(false);
  // O foco já esteve nesta janela desde que ela apareceu.
  const teveFoco = useRef(false);
  // Alguma tecla já foi solta nesta janela desde que ela apareceu.
  const soltou = useRef(false);
  const dentro = () =>
    [document.activeElement as HTMLElement | null, ultimo.current].find((e) =>
      janela.current?.contains(e),
    ) ?? janela.current;
  const perguntar = (ir: () => void) => {
    setVoltarA(dentro());
    depois.current = ir;
    setPerguntando(true);
  };
  // Com o envio a caminho, a gravação segue mesmo com a janela fechada:
  // perguntar "sair sem salvar" prometeria o que não se cumpre. Quem diz que
  // está enviando é o próprio botão (`carregando`).
  const vigia = !!perguntaAoFechar || travaNoEnvio;
  const enviando = () =>
    vigia && !!janela.current?.querySelector("button[aria-busy=true]");
  // O "voltar" do navegador e o fechar da aba seguem as regras do X: nada
  // mudado, passam; algo mudado, a mesma pergunta; enviando, a janela fica.
  // A tela que cuida do próprio voltar (`pedirSaida`, com `aoResponder`)
  // fica só com o aviso da aba: duas guardas no mesmo passo perguntariam
  // em dobro.
  //
  // Toda janela aberta se inscreve, também a que não tem formulário: sozinha
  // ela deixa o passo seguir, mas por cima de outra (a confirmação "Arquivar
  // este aviso?" sobre o aviso) o passo fecharia as duas de uma vez, e então
  // é ela quem responde, fechando só a si mesma.
  const passeParaFechar = useSegurarVoltarDaJanela(aberto && !perguntaDeSaida, {
    // Sem formulário não há o que perder: nem pergunta, nem aviso da aba.
    haOQuePerder: () => !!perguntaAoFechar && temMudanca(),
    enviando,
    perguntar,
    temOutraPorBaixo: () =>
      !!janela.current && janelasAbertas().indexOf(janela.current) > 0,
    fechar: () => fecharDeVez(),
    soAba: !!aoResponder,
  });
  // A janela que mora no endereço fecha andando o histórico para trás: com
  // o passe, esse passo não é tomado pelo voltar da pessoa.
  const fecharDeVez = () => {
    // Só a janela com formulário: a que não tem não anda o histórico, e o
    // passe calaria por um instante a guarda da página de baixo.
    if (perguntaAoFechar) passeParaFechar();
    aoFechar();
  };
  // O botão pode mudar sem que esta peça redesenhe: quem avisa é o DOM.
  const [no, setNo] = useState<HTMLDivElement | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [demorou, setDemorou] = useState(false);
  const [botoesNoMiolo, setBotoesNoMiolo] = useState(0);
  const assumir = useCallback(() => {
    setBotoesNoMiolo((n) => n + 1);
    return () => setBotoesNoMiolo((n) => n - 1);
  }, []);
  useEffect(() => {
    if (!no || !vigia) return;
    const olhar = () =>
      setOcupada(!!no.querySelector("button[aria-busy=true]"));
    olhar();
    const observador = new MutationObserver(olhar);
    observador.observe(no, {
      attributes: true,
      attributeFilter: ["aria-busy"],
      childList: true,
      subtree: true,
    });
    return () => {
      observador.disconnect();
      setOcupada(false);
    };
  }, [no, vigia]);
  useEffect(() => {
    if (!ocupada) return;
    const espera = setTimeout(() => setDemorou(true), ESPERA_DO_ENVIO);
    return () => {
      clearTimeout(espera);
      setDemorou(false);
    };
  }, [ocupada]);
  // Sair com o envio preso. A navegação do app fica na fila atrás dele, e a
  // tela pode estar velha: recarregar mostra o que foi gravado.
  const sairSemResposta = () => {
    fecharDeVez();
    setTimeout(() => window.location.reload(), ANTES_DE_RECARREGAR);
  };
  useEffect(() => {
    if (!aberto || !seguraAba) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [aberto, seguraAba]);
  // Cancelar e Voltar, ao lado do X, também mostram que esperam. A marca é
  // posta aqui para valer em toda janela; o toque neles já não fecha.
  useEffect(() => {
    if (!no || !ocupada || demorou) return;
    const botoes = no.querySelectorAll("[data-fechar], [data-sai]");
    for (const b of botoes) b.setAttribute("aria-disabled", "true");
    return () => {
      for (const b of botoes) b.removeAttribute("aria-disabled");
    };
  }, [no, ocupada, demorou]);
  const fechar = () => {
    if (enviando()) {
      // Passou do tempo: sai sem pergunta, que prometeria o que não se sabe.
      if (demorou) return sairSemResposta();
      // O toque fora tira o foco da janela, que continua aberta.
      setTimeout(() => {
        dentro()?.focus();
        // O último campo desabilita no envio e não aceita o foco.
        if (!janela.current?.contains(document.activeElement)) {
          janela.current?.focus();
        }
      });
      return;
    }
    if (perguntaAoFechar && temMudanca()) perguntar(fecharDeVez);
    else fecharDeVez();
  };
  const P = alerta ? AlertDialog : Dialog;
  const origem = useRef<HTMLElement | null>(null);
  // O PAR de quem abriu. As listas têm duas formas (tabela e linhas) e trocam
  // de uma para a outra quando a largura muda: girar o aparelho com a janela
  // aberta tira da tela o botão que a abriu, e o foco devolvido a ele caía no
  // corpo da página. O par é o controle do mesmo tipo e com o mesmo nome que
  // está à vista depois da troca ("Gerar: Equipamentos" na tabela e nas
  // linhas). Só vale com TRÊS provas de que é a mesma coisa em outra forma:
  // a largura mudou com a janela aberta; o nome era único naquela parte da
  // página ao abrir; e é único de novo ao fechar. Sem a primeira, o botão
  // sumiu por outro motivo (o item foi arquivado ou excluído), e o único de
  // mesmo nome que sobrou é OUTRO item: o "⋯" do Corredor do 1º andar depois
  // de arquivar o Corredor do térreo. Foco no item errado é pior que foco no
  // começo da página.
  const par = useRef<{
    de: HTMLElement | null;
    regiao: Element | null;
    unico: boolean;
    largura: number;
    larguraMudou: boolean;
  }>({ de: null, regiao: null, unico: false, largura: 0, larguraMudou: false });

  // Lido ao abrir, sem refazer o efeito quando a tela troca quem recebe.
  const devolverA = useRef(devolverFocoA);
  devolverA.current = devolverFocoA;

  // Layout: roda antes de o Radix levar o foco para dentro da janela.
  useLayoutEffect(() => {
    if (!aberto) return;
    origem.current = document.activeElement as HTMLElement | null;
    const de = devolverA.current ?? origem.current;
    const regiao = de?.closest(REGIOES) ?? null;
    par.current = {
      de,
      regiao,
      unico: !!de && !!regiao && iguaisA(de, regiao).length === 0,
      largura: window.innerWidth,
      larguraMudou: false,
    };
    const aoMudar = () => {
      if (window.innerWidth !== par.current.largura) {
        par.current.larguraMudou = true;
      }
    };
    window.addEventListener("resize", aoMudar);
    return () => window.removeEventListener("resize", aoMudar);
  }, [aberto]);

  // O botão que envia desabilita ou some (a senha gerada toma o lugar dele) e
  // o foco cairia atrás da janela. Sem dependências: confere a cada desenho.
  const janela = useRef<HTMLDivElement | null>(null);
  const guardar = useCallback((e: HTMLDivElement | null) => {
    janela.current = e;
    // Janela que saiu do documento (fechou, ou a página foi guardada pelo
    // "voltar") começa de novo: quem põe o primeiro foco é o Radix.
    if (!e) {
      teveFoco.current = false;
      soltou.current = false;
    }
    setNo(e);
  }, []);
  // SÓ DEPOIS DO PRIMEIRO FOCO. Quem chega por um endereço que já abre a
  // janela tem o foco no corpo da página, e este efeito roda antes de o Radix
  // pôr o foco no primeiro controle: ele levava o foco à moldura, o Radix via
  // o foco já dentro da janela e não fazia mais nada. O socorro é para o foco
  // que ESTAVA na janela e caiu; o primeiro foco é do Radix. O prazo é só uma
  // rede: se ninguém puser o foco, ele não fica atrás do véu.
  useEffect(() => {
    if (!aberto) return;
    const caiu = () => {
      const foco = document.activeElement;
      return foco === document.body || !!foco?.matches(":disabled");
    };
    if (!caiu()) return;
    if (teveFoco.current) {
      janela.current?.focus();
      return;
    }
    const espera = setTimeout(() => {
      if (caiu()) janela.current?.focus();
    }, ESPERA_DO_PRIMEIRO_FOCO);
    return () => clearTimeout(espera);
  });

  // O pedido da tela segue as mesmas regras de quem toca em fechar.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só o pedido novo conta
  useEffect(() => {
    if (!pedirSaida) return;
    if (!enviando()) {
      perguntar(fecharDeVez);
      return;
    }
    // Enviando, a janela só fica: quem pede já está avançando o histórico de
    // volta, e fechar no meio disso a faria reabrir.
    aoResponder?.();
  }, [pedirSaida]);
  const responder = () => {
    setPerguntando(false);
    aoResponder?.();
  };
  return (
    <P.Root open={aberto} onOpenChange={(v) => !v && fechar()}>
      <P.Content
        ref={guardar}
        data-janela
        // `scroll-py-1`: em tela baixa quem rola é a janela inteira, e o
        // controle trazido à vista pelo Tab encostava na beirada, com o
        // contorno de foco cortado. São 4 de folga, como o miolo já tem.
        className="scroll-py-1 [&_:is([data-fechar],[data-sai])[aria-disabled=true]]:cursor-wait [&_:is([data-fechar],[data-sai])[aria-disabled=true]]:opacity-50"
        size="3"
        maxWidth={LARGURAS[largura]}
        {...(texto ? {} : { "aria-describedby": descritaPor })}
        // O AlertDialog só foca um AlertDialog.Cancel, que não usamos:
        // sem isto o foco fica atrás da janela. Vai para a janela, e
        // não para um botão: um Enter a mais não confirma nada. A tela
        // pede o mesmo com `focoNaMoldura`.
        onOpenAutoFocus={
          alerta || focoNaMoldura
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
          // Quem abriu saiu da tela porque a lista trocou de forma: vale o
          // par (ver acima as três provas).
          const quemAbriu = devolverFocoA ?? origem.current;
          const p = par.current;
          const candidatos =
            !aceitaFoco(quemAbriu) &&
            quemAbriu &&
            quemAbriu === p.de &&
            p.unico &&
            p.larguraMudou &&
            p.regiao?.isConnected
              ? iguaisA(quemAbriu, p.regiao)
              : [];
          const alvo = candidatos.length === 1 ? candidatos[0] : quemAbriu;
          const abertas = janelasAbertas();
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
        // O valor de antes é anotado quando a pessoa chega ao campo.
        onFocusCapture={(e) => {
          teveFoco.current = true;
          campos.anotar(e);
          if (e.target !== janela.current) {
            ultimo.current = e.target as HTMLElement;
            // Foco que chegou pelo Tab vem inteiro para a vista. O navegador
            // sozinho traz só a linha do cursor de um campo de texto, e a
            // volta do último controle para o primeiro (feita pelo Radix)
            // foca sem rolar: o foco ficava num botão fora da tela.
            // "nearest": quem já está inteiro à vista não se mexe.
            if (porTab.current) {
              (e.target as HTMLElement).scrollIntoView({
                block: "nearest",
                inline: "nearest",
              });
            }
          }
        }}
        onKeyDownCapture={(e) => {
          // TECLA QUE JÁ VINHA APERTADA NÃO ACIONA NADA. Quem abre a janela
          // com Enter (ou Espaço) e demora a soltar manda a repetição da
          // tecla para o que recebeu o foco: o botão que grava, o campo que
          // envia o formulário, o "⋯" e em seguida o primeiro item dele. Até
          // a primeira soltura depois de abrir, a repetição para aqui. Vale
          // também para o menu e a lista abertos de dentro da janela, que o
          // React trata como filhos dela. Onde se escreve, a tecla segue:
          // segurar Enter num texto de várias linhas pula linhas.
          const ondeEscreve = (e.target as HTMLElement).matches(
            e.key === "Enter"
              ? "textarea, [contenteditable]"
              : "textarea, [contenteditable], input:not([type=checkbox], [type=radio], [type=button], [type=submit])",
          );
          if (
            (e.key === "Enter" || e.key === " ") &&
            e.repeat &&
            !soltou.current &&
            !ondeEscreve
          ) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          campos.anotar(e);
          porTab.current = e.key === "Tab";
          // A marca liga a folga de rolagem do miolo só para quem anda pelo
          // Tab (ver a `div` do miolo).
          e.currentTarget.toggleAttribute("data-por-tab", porTab.current);
          // SHIFT+TAB SEM NINGUÉM ANTES. A trava do Radix só dá a volta
          // quando o foco está no primeiro controle da lista dela. Com o foco
          // na própria janela (ela abre assim quando o conteúdo chega depois)
          // ou numa opção de grupo (para o Radix o primeiro é a caixa do
          // grupo, e não a opção), o navegador levava o foco para a página
          // de trás, coberta pelo véu, ou ele ficava preso. Aqui a volta é
          // feita à mão: não havendo parada antes, o foco vai para a última.
          const alvo = e.target as HTMLElement;
          const estaJanela = janela.current;
          if (
            e.key !== "Tab" ||
            !e.shiftKey ||
            e.altKey ||
            e.ctrlKey ||
            e.metaKey ||
            !estaJanela ||
            // Tecla de uma janela aberta por cima: quem cuida é ela.
            alvo.closest("[data-janela]") !== estaJanela
          ) {
            return;
          }
          const paradas = paradasDoTab(estaJanela);
          // A caixa em volta do alvo (a do grupo de opções) não conta como
          // parada anterior: o foco nela volta para a própria opção.
          const haAntes = paradas.some(
            (p) =>
              !p.contains(alvo) &&
              p.compareDocumentPosition(alvo) &
                Node.DOCUMENT_POSITION_FOLLOWING,
          );
          if (haAntes) return;
          const ultima = paradas.at(-1);
          // CAMPO DE VÁRIAS PARTES (a data: dia, mês e ano). O Shift+Tab
          // dentro dele volta uma parte, e só da primeira é que sai do campo.
          // Daqui não dá para saber em qual parte o foco está: o navegador
          // faz o que sabe, e a volta só acontece se o campo perdeu o foco.
          // A tecla não segue adiante, senão a trava do Radix dá a volta ela
          // mesma, do mês direto para o último controle.
          if (alvo.matches(DE_VARIAS_PARTES)) {
            e.stopPropagation();
            let saiu = false;
            const anotar = () => {
              saiu = true;
            };
            alvo.addEventListener("blur", anotar, { once: true });
            // O navegador move o foco logo depois da tecla, antes deste prazo.
            setTimeout(() => {
              alvo.removeEventListener("blur", anotar);
              if (saiu) ultima?.focus({ preventScroll: true });
            }, 0);
            return;
          }
          e.preventDefault();
          ultima?.focus({ preventScroll: true });
        }}
        onKeyUpCapture={() => {
          soltou.current = true;
        }}
        // Só o teclado rola: no toque e no clique, mexer no controle entre
        // o apertar e o soltar faria o toque cair em outro lugar.
        onPointerDownCapture={(e) => {
          campos.anotar(e);
          porTab.current = false;
          e.currentTarget.removeAttribute("data-por-tab");
        }}
        onClickCapture={(e) => {
          const botao = (e.target as Element).closest<HTMLElement>(
            "[data-fechar], [data-sai]",
          );
          if (passa.current) {
            passa.current = false;
            return;
          }
          if (!botao || !vigia) return;
          const preso = enviando();
          const pergunta =
            botao.matches("[data-fechar]") &&
            !!perguntaAoFechar &&
            temMudanca();
          if (!preso && !pergunta) return;
          e.preventDefault();
          e.stopPropagation();
          if (preso) {
            if (demorou) sairSemResposta();
            return;
          }
          // O botão nem sempre fecha a janela: às vezes volta um passo.
          perguntar(() => {
            passeParaFechar();
            passa.current = true;
            botao.click();
            // Botão que não reagiu não deixa o passe armado.
            passa.current = false;
          });
        }}
      >
        {/* A alça da folha: 48 por 4, como a do Dub. */}
        <span
          aria-hidden="true"
          data-alca
          className="mx-auto h-1 w-12 shrink-0 rounded-full bg-borda sm:hidden"
        />
        {/* O recuo à direita guarda o lugar do botão de fechar, e o do "⋯"
            quando há um. */}
        <div
          className={cn(
            "shrink-0 wrap-anywhere",
            !alerta && (menu ? "pr-24" : "pr-12"),
          )}
        >
          <Flex wrap="wrap" align="center" gap="2">
            <P.Title as="h2" size="4" mb="0" trim="normal">
              {titulo}
            </P.Title>
            {apoio}
          </Flex>
          {/* Mesmo topo do X. Fica preso ao canto, e não à linha do título,
              que quebra em várias; no documento continua aqui, para o foco e
              o Tab seguirem a ordem de antes. */}
          {menu && (
            <div className="absolute top-3 right-[3.75rem] sm:top-4">
              {menu}
            </div>
          )}
          {texto && (
            <P.Description size="3" color="gray" mt="2">
              {texto}
            </P.Description>
          )}
        </div>
        {/* Quem rola é só o miolo: o título, o botão de fechar e o rodapé
            ficam presos. Margem negativa e recuo iguais: a barra de rolagem
            encosta na borda da janela e o conteúdo continua no recuo (16 no
            celular, 24 no computador). Em cima e embaixo, 4, para o
            contorno de foco de um campo não ser cortado; e a mesma folga
            na rolagem, para o controle que o Tab traz à vista parar a esses
            4 da beirada em vez de encostar nela. Só pelo Tab (a marca
            `data-por-tab` da janela): no toque, a linha meio escondida que a
            pessoa tocou andaria 4 a mais debaixo do dedo. */}
        <div className="-mx-4 -my-1 flex min-h-0 flex-col in-data-por-tab:scroll-py-1 gap-4 overflow-y-auto px-4 py-1 sm:-mx-6 sm:px-6">
          <EnvioDemorado.Provider value={demorou}>
            <AvisoNoMiolo.Provider
              value={vigia ? { texto: avisoDeDemora, assumir } : undefined}
            >
              {children}
            </AvisoNoMiolo.Provider>
          </EnvioDemorado.Provider>
        </div>
        {botoesNoMiolo === 0 && (
          <AvisoDeDemora demorou={demorou} texto={avisoDeDemora} />
        )}
        {rodape && (
          <Flex
            direction={{ initial: "column-reverse", sm: "row" }}
            justify="end"
            gap="2"
            flexShrink="0"
            // Os botões ficam a 24 do conteúdo (o vão da janela dá 16).
            mt="2"
          >
            <EnvioDemorado.Provider value={demorou}>
              {rodape}
            </EnvioDemorado.Provider>
          </Flex>
        )}
        {!alerta && (
          <Dialog.Close>
            <BotaoIcone
              aria-label="Fechar"
              title="Fechar"
              // Enquanto o envio prende a janela, o X mostra que espera.
              aria-disabled={(ocupada && !demorou) || undefined}
              className="absolute top-3 right-2 aria-disabled:cursor-wait aria-disabled:opacity-50 sm:top-4 sm:right-4"
            >
              <X aria-hidden="true" />
            </BotaoIcone>
          </Dialog.Close>
        )}
      </P.Content>
      {perguntaAoFechar && (
        <Dialogo
          alerta
          perguntaDeSaida
          aberto={aberto && perguntando}
          aoFechar={responder}
          devolverFocoA={voltarA}
          titulo={TEXTOS_DE_SAIDA[perguntaAoFechar].titulo}
          texto={TEXTOS_DE_SAIDA[perguntaAoFechar].texto}
        >
          <BotoesDoDialogo>
            <Botao
              tamanho="grande"
              onClick={() => {
                responder();
                // Primeiro a pergunta sai e devolve o foco à janela; só então
                // esta fecha, como num fechar comum, e o foco volta a quem a
                // abriu.
                setTimeout(() => depois.current(), ESPERA_DA_PERGUNTA);
              }}
            >
              {TEXTOS_DE_SAIDA[perguntaAoFechar].sair}
            </Botao>
            <Botao variante="secundario" tamanho="grande" onClick={responder}>
              Continuar aqui
            </Botao>
          </BotoesDoDialogo>
        </Dialogo>
      )}
    </P.Root>
  );
}

// Sempre na janela, vazio, para o leitor de tela anunciar quando o texto
// chegar. Fica acima dos botões: antes do rodapé ou em `BotoesDoDialogo`.
function AvisoDeDemora({
  demorou,
  texto,
}: {
  demorou: boolean;
  texto: string;
}) {
  const aviso = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    if (!demorou) return;
    // O aviso ocupa espaço: os botões continuam à vista.
    aviso.current?.parentElement
      ?.querySelector("button[aria-busy=true]")
      ?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [demorou]);
  return (
    <output
      ref={aviso}
      className={
        demorou ? "shrink-0 text-leitura text-atencao wrap-anywhere" : "sr-only"
      }
    >
      {demorou ? texto : null}
    </output>
  );
}

/**
 * Cancelar ou Voltar que desabilita durante o envio e volta a valer quando o
 * envio passa do tempo.
 */
export function BotaoQueFecha({
  disabled,
  ...resto
}: ComponentProps<typeof Botao>) {
  const demorou = useContext(EnvioDemorado);
  return (
    <Botao
      data-sai
      disabled={disabled && !demorou}
      // Sem este atributo o Themes não o pinta de parado: fica no mesmo tom do
      // X e dos outros botões que esperam (só a opacidade).
      data-disabled={undefined}
      {...resto}
    />
  );
}

/** Botões do diálogo: largura toda, o primário em cima. Entre eles: 8. */
export function BotoesDoDialogo({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <AvisoDeDemoraAqui />
      {children}
    </div>
  );
}

/**
 * O aviso de demora junto de um botão que envia e fica no miolo, fora de
 * `BotoesDoDialogo`: sem isto ele sai no pé da janela, longe do que a pessoa
 * tocou. Ponha ao lado do botão, no mesmo pai, e só quando o botão existir.
 */
export function AvisoDeDemoraAqui() {
  const demorou = useContext(EnvioDemorado);
  const aviso = useContext(AvisoNoMiolo);
  const assumir = aviso?.assumir;
  useEffect(() => assumir?.(), [assumir]);
  return aviso ? <AvisoDeDemora demorou={demorou} texto={aviso.texto} /> : null;
}
