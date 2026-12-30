"use client";

// Um formulário com dado digitado segura TODA saída da tela num lugar só: os
// links da casca (menu, barra de baixo, sino, caminho, marca, conta) e os da
// própria tela. Quem sai sem ser por link (Sair da conta, Ler QR) passa por
// `aoSairDaTela`.
//
// Também segura as duas saídas que não passam por link nenhum:
// - o "voltar" (ou "avançar") do navegador, que abre a MESMA pergunta;
// - fechar ou recarregar a aba, em que só o navegador pode perguntar, com o
//   aviso dele (`beforeunload`).
// Nada é empilhado no histórico: depois de salvar não sobra "voltar" a mais.
//
// A janela com formulário (`Dialogo` com `perguntaAoFechar`) segura essas duas
// mesmas saídas por `useSegurarVoltarDaJanela`, com a pergunta dela. Janela e
// página combinam aqui quem responde, para a pessoa ouvir uma pergunta só.

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { janelasAbertas } from "./janelas-abertas";

type Guarda = (ir: () => void) => void;

// O pedaço da API de navegação do navegador que usamos. Ela avisa ANTES de
// o histórico andar e deixa cancelar o passo, coisa que o aviso antigo
// (`popstate`) não faz: ele chega com a página já trocada.
type Entrada = { key: string; url: string | null };
type PassoNoHistorico = {
  navigationType: "push" | "replace" | "reload" | "traverse";
  cancelable: boolean;
  hashChange: boolean;
  destination: Entrada;
  preventDefault(): void;
};
type Navegacao = {
  /** Vai para uma entrada do histórico pela chave dela. */
  traverseTo(chave: string): {
    committed: Promise<unknown>;
    finished: Promise<unknown>;
  };
  addEventListener(
    tipo: "navigate",
    ouvinte: (e: PassoNoHistorico) => void,
  ): void;
  removeEventListener(
    tipo: "navigate",
    ouvinte: (e: PassoNoHistorico) => void,
  ): void;
};
const navegacao = () =>
  (window as unknown as { navigation?: Navegacao }).navigation;

let guarda: Guarda | undefined;

// As janelas abertas que seguram o voltar, a de cima por último.
type JanelaQueSegura = {
  haOQuePerder(): boolean;
  enviando(): boolean;
  /** Há outra janela aberta, e à vista, por baixo desta. */
  temOutraPorBaixo(): boolean;
};
const janelas: JanelaQueSegura[] = [];
/**
 * Quem responde pelo voltar. Janela sobre janela: a de cima, mesmo limpa,
 * porque o passo dado fecharia as duas de uma vez. Senão, a mais de cima com
 * algo a perder (ou enviando).
 */
const janelaQueResponde = () => {
  const deCima = [...janelas].reverse();
  return (
    deCima.find((j) => j.temOutraPorBaixo()) ??
    deCima.find((j) => j.haOQuePerder() || j.enviando())
  );
};
// A pessoa confirmou a saída na pergunta de uma janela: o passo que vem a
// seguir passa por todo mundo, também pela página de baixo.
let janelaConfirmou = false;
const VALIDADE_DO_PASSE = 1000;
/**
 * A janela vai fechar de propósito (a pessoa confirmou, ou tocou em fechar
 * sem nada mudado). A que mora no endereço fecha andando o histórico para
 * trás: sem este passe, esse passo seria tomado pelo voltar da pessoa. Vale
 * até a pessoa mexer na página de novo, e por pouco tempo: o passo da janela
 * vem na hora, e um passe esquecido deixaria o próximo voltar da pessoa sair
 * sem pergunta de um formulário por baixo.
 */
export function confirmarSaidaDaJanela() {
  if (janelaConfirmou) return;
  janelaConfirmou = true;
  const voltouAMexer = () => {
    janelaConfirmou = false;
    clearTimeout(prazo);
    document.removeEventListener("pointerdown", voltouAMexer, true);
    document.removeEventListener("keydown", voltouAMexer, true);
  };
  const prazo = setTimeout(voltouAMexer, VALIDADE_DO_PASSE);
  // Depois do toque em curso: é ele mesmo que confirma a saída.
  setTimeout(() => {
    if (!janelaConfirmou) return;
    document.addEventListener("pointerdown", voltouAMexer, true);
    document.addEventListener("keydown", voltouAMexer, true);
  });
}

/**
 * A janela com formulário segura o "voltar" do navegador e o fechar da aba,
 * pelas mesmas regras de `useSegurarSaida`: nada mudado, o passo segue; algo
 * mudado, o passo é cancelado e `perguntar` abre a pergunta da janela, com o
 * que fazer se a pessoa confirmar; enviando, só segura.
 *
 * Devolve o passe que a janela dá antes de fechar de propósito.
 */
export function useSegurarVoltarDaJanela(
  ativa: boolean,
  janela: Omit<JanelaQueSegura, "temOutraPorBaixo"> & {
    temOutraPorBaixo?(): boolean;
    perguntar(sair: () => void): void;
    /** Fecha só esta janela, como o botão de fechar. */
    fechar?(): void;
    /**
     * A tela cuida do próprio "voltar" (as que moram no endereço e pedem a
     * pergunta por conta própria): aqui fica só o aviso de fechar a aba.
     */
    soAba?: boolean;
  },
) {
  // As funções mudam a cada desenho; quem ouve o navegador usa as últimas.
  const ultima = useRef(janela);
  ultima.current = janela;
  const soAba = janela.soAba ?? false;

  useEffect(() => {
    if (!ativa) return;
    const eu: JanelaQueSegura = {
      haOQuePerder: () => ultima.current.haOQuePerder(),
      enviando: () => ultima.current.enviando(),
      temOutraPorBaixo: () => ultima.current.temOutraPorBaixo?.() ?? false,
    };

    // Só com algo mudado, como na página. Duas janelas (ou janela e página)
    // pedindo o aviso dão um aviso só: é o navegador quem mostra.
    const aoDescarregar = (e: BeforeUnloadEvent) => {
      if (!janelaConfirmou && eu.haOQuePerder()) e.preventDefault();
    };
    window.addEventListener("beforeunload", aoDescarregar);
    if (soAba) {
      return () => window.removeEventListener("beforeunload", aoDescarregar);
    }

    janelas.push(eu);
    const nav = navegacao();
    const aoAndar = (e: PassoNoHistorico) => {
      // As mesmas portas de `useSegurarSaida`, pelos mesmos motivos.
      if (e.navigationType !== "traverse" || !e.cancelable) return;
      if (e.hashChange || janelaConfirmou) return;
      if (e.destination.url === window.location.href) return;
      // Outra janela responde; sozinha e limpa, esta deixa o passo seguir (a
      // página de baixo, se tiver o que perder, responde).
      if (!nav || janelaQueResponde() !== eu) return;
      e.preventDefault();
      if (eu.enviando()) return;
      // Sobre outra janela, o voltar fecha só esta: o histórico não anda.
      if (eu.temOutraPorBaixo()) {
        setTimeout(() => {
          const fechar = () => ultima.current.fechar?.();
          if (eu.haOQuePerder()) ultima.current.perguntar(fechar);
          else fechar();
        });
        return;
      }
      const chave = e.destination.key;
      setTimeout(() =>
        ultima.current.perguntar(() => {
          confirmarSaidaDaJanela();
          const ida = nav.traverseTo(chave);
          ida.committed.catch(() => {});
          ida.finished.catch(() => {});
        }),
      );
    };
    nav?.addEventListener("navigate", aoAndar);

    return () => {
      janelas.splice(janelas.indexOf(eu), 1);
      window.removeEventListener("beforeunload", aoDescarregar);
      nav?.removeEventListener("navigate", aoAndar);
    };
  }, [ativa, soAba]);

  return confirmarSaidaDaJanela;
}

// A gaveta leva este tempo para sair e devolver o foco.
const ESPERA_DO_FECHO = 350;

/** Faz o que sai da tela, ou pergunta antes, se há o que perder. */
export function aoSairDaTela(ir: () => void) {
  if (guarda) guarda(ir);
  else ir();
}

/**
 * Com `sujo`, `perguntar` recebe o que fazer se a pessoa confirmar a saída. A
 * janela é da tela, com o texto dela.
 */
export function useSegurarSaida(
  sujo: boolean,
  perguntar: Guarda,
  {
    soLinks = false,
  }: {
    /**
     * A peça segura só os links e o `aoSairDaTela`. Para a tela que cuida do
     * "voltar" e do fechar da aba por conta própria (as senhas geradas em
     * Adicionar várias pessoas): duas guardas no mesmo "voltar" perguntariam
     * em dobro.
     */
    soLinks?: boolean;
  } = {},
) {
  const router = useRouter();
  // A função muda a cada desenho; quem ouve o clique usa a última.
  const ultima = useRef(perguntar);
  ultima.current = perguntar;

  useEffect(() => {
    if (!sujo) return;
    // Pedida de dentro de um menu ou da gaveta: eles se fecham antes, e a
    // pergunta só abre quando o foco já voltou a quem os abriu. É para lá que
    // ele volta se a pessoa desistir.
    // A pessoa confirmou a saída: o que vier a seguir não pergunta de novo.
    let confirmada = false;
    let soltar = () => {};
    const minha: Guarda = (sair) => {
      const ir = () => {
        // Vale até a pessoa mexer na página de novo, e não por um tempo: uma
        // saída lenta (Sair da conta com a rede ruim) não pode pedir o aviso
        // do navegador depois de já confirmada. Se a saída falhar e a pessoa
        // seguir digitando, a proteção volta.
        confirmada = true;
        const voltouAMexer = () => {
          confirmada = false;
          document.removeEventListener("pointerdown", voltouAMexer, true);
          document.removeEventListener("keydown", voltouAMexer, true);
        };
        soltar = voltouAMexer;
        document.addEventListener("pointerdown", voltouAMexer, true);
        document.addEventListener("keydown", voltouAMexer, true);
        sair();
      };
      const [aberto] = janelasAbertas(
        "[role=menu][data-state=open], [role=dialog][data-state=open]",
      );
      if (!aberto) return ultima.current(ir);
      // Com o clique já impedido, o menu não se fecha sozinho: o Esc fecha.
      if (aberto.getAttribute("role") === "menu") {
        aberto.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      }
      setTimeout(() => ultima.current(ir), ESPERA_DO_FECHO);
    };
    guarda = minha;
    const aoClicar = (e: MouseEvent) => {
      // Abrir em outra aba ou janela não tira ninguém daqui.
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
        return;
      }
      const link = (e.target as Element).closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target === "_blank" || link.hasAttribute("download")) return;
      // "#conteudo" e afins andam dentro da própria página.
      if (link.getAttribute("href")?.startsWith("#")) return;
      const para = new URL(link.href);
      if (para.origin !== window.location.origin) return;
      if (
        para.pathname === window.location.pathname &&
        para.search === window.location.search
      ) {
        return;
      }
      // Só impede a navegação: o resto do toque segue (a gaveta se fecha), e
      // o Link do Next não anda com o clique já impedido.
      e.preventDefault();
      minha(() => router.push(para.pathname + para.search + para.hash));
    };
    document.addEventListener("click", aoClicar, true);
    const largarLinks = () => {
      document.removeEventListener("click", aoClicar, true);
      soltar();
      if (guarda === minha) guarda = undefined;
    };
    if (soLinks) return largarLinks;

    // FECHAR OU RECARREGAR A ABA. O navegador mostra o aviso dele, e só com
    // algo por salvar: este ouvinte só existe enquanto `sujo`.
    const aoDescarregar = (e: BeforeUnloadEvent) => {
      if (!confirmada && !janelaConfirmou) e.preventDefault();
    };
    window.addEventListener("beforeunload", aoDescarregar);

    // O VOLTAR DO NAVEGADOR. O navegador avisa antes de andar no histórico:
    // o passo é cancelado (a página nem chega a trocar, e nada digitado se
    // perde) e a tela pergunta. "Sair" refaz o mesmo passo, já confirmado.
    // Navegador sem essa API (os de antes de 2026) segue como era: o voltar
    // sai sem perguntar.
    const nav = navegacao();
    const aoAndar = (e: PassoNoHistorico) => {
      // Só o passo no histórico; e só quando o navegador deixa cancelar (ele
      // nega o segundo "voltar" seguido, para ninguém ficar preso na página).
      if (e.navigationType !== "traverse" || !e.cancelable) return;
      // Mudou só o "#": é a mesma página, nada se perde.
      if (e.hashChange || confirmada) return;
      // O passo leva a este mesmo endereço: é a mesma tela, e nada se perde.
      // É o caso da tela que empilhou uma entrada a mais para segurar o
      // voltar (as senhas de Adicionar várias pessoas) e agora a desfaz com
      // `history.back()`: tomar esse passo pelo voltar da pessoa abria a
      // pergunta sozinha.
      if (e.destination.url === window.location.href) return;
      // Uma janela por cima com algo a perder responde no lugar da página,
      // e a saída confirmada nela vale aqui: a pessoa ouve uma pergunta só.
      if (janelaConfirmou || janelaQueResponde()) return;
      if (!nav) return;
      e.preventDefault();
      // Com o envio a caminho a gravação segue de qualquer jeito: perguntar
      // "sair sem salvar" prometeria o que não se cumpre. A pessoa só fica.
      if (document.querySelector("button[aria-busy=true]")) return;
      // Para onde o passo ia. "Sair" vai para ESSA entrada, pela chave dela:
      // contar passos (`history.go`) falhava no avançar, que não andava.
      const chave = e.destination.key;
      // A pergunta só abre depois que este aviso termina. Uma pergunta que
      // responde na hora (a caixa do navegador) andaria o histórico com o
      // passo cancelado ainda em curso, e a pessoa voltava duas telas.
      setTimeout(() =>
        minha(() => {
          // A promessa falha se o passo for interrompido: não há o que
          // fazer com isso, e sem tratar o navegador acusa erro solto.
          const ida = nav.traverseTo(chave);
          ida.committed.catch(() => {});
          ida.finished.catch(() => {});
        }),
      );
    };
    nav?.addEventListener("navigate", aoAndar);

    return () => {
      largarLinks();
      window.removeEventListener("beforeunload", aoDescarregar);
      nav?.removeEventListener("navigate", aoAndar);
    };
  }, [sujo, router, soLinks]);
}
